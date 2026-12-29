<?php

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function sendJsonResponse(array $data, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function parseInteger($value, int $minimum): mixed
{
    if (!is_string($value) && !is_int($value)) {
        return false;
    }

    return filter_var($value, FILTER_VALIDATE_INT, [
        'options' => ['min_range' => $minimum, 'max_range' => 2147483647]
    ]);
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    $serviceFields = ['acces_pmr', 'accueil_animaux', 'sanitaires', 'restauration'];

    if (!in_array($method, ['GET', 'POST', 'PUT'], true)) {
        header('Allow: GET, POST, PUT');
        sendJsonResponse(['erreur' => 'Méthode non autorisée.'], 405);
    }

    $pdo = require __DIR__ . '/database_connection.php';

    if ($method === 'GET') {
        $statement = $pdo->query("
            SELECT c.*, co.nom_commune, co.code_postal,
                   TIMESTAMPDIFF(SECOND, c.date_maj_centre, NOW()) >
                   COALESCE(p.valeur_parametre, 24) * 3600 AS information_ancienne
            FROM CENTRE c
            JOIN COMMUNE co ON co.code_insee = c.code_insee
            LEFT JOIN PARAMETRE p ON p.cle_parametre = 'seuil_anciennete'
            ORDER BY co.nom_commune, c.nom_centre
        ");
        $centers = $statement->fetchAll(PDO::FETCH_ASSOC);

        foreach ($centers as &$center) {
            $center['information_ancienne'] = (bool) $center['information_ancienne'];
            foreach ($serviceFields as $serviceField) {
                $center[$serviceField] = (bool) $center[$serviceField];
            }
        }
        unset($center);

        sendJsonResponse($centers);
    }

    session_start(['read_and_close' => true, 'use_strict_mode' => true]);

    if (!isset($_SESSION['id_agent'])) {
        sendJsonResponse(['erreur' => 'Connecte-toi pour enregistrer un centre.'], 401);
    }

    $statement = $pdo->prepare('
        SELECT role_agent FROM AGENT
        WHERE id_agent = ? AND compte_actif = TRUE
    ');
    $statement->execute([$_SESSION['id_agent']]);

    if (!in_array($statement->fetchColumn(), ['AGENT', 'ADMIN'], true)) {
        sendJsonResponse(['erreur' => 'Ce compte ne peut pas enregistrer de centre.'], 403);
    }

    $contentType = explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0];
    if (strtolower(trim($contentType)) !== 'application/json') {
        sendJsonResponse(['erreur' => 'Le formulaire doit être envoyé en JSON.'], 415);
    }

    $data = json_decode(file_get_contents('php://input'), true);

    if (!is_array($data)) {
        sendJsonResponse(['erreur' => 'Le contenu JSON est invalide.'], 400);
    }

    foreach (['nom_centre', 'adresse_centre', 'code_insee', 'etat_centre'] as $field) {
        if (!is_string($data[$field] ?? null) || trim($data[$field]) === '') {
            sendJsonResponse(['erreur' => 'Renseigne le nom, l’adresse, la commune et l’état du centre.'], 422);
        }
        $data[$field] = trim($data[$field]);
    }

    if (!preg_match('/^.{1,100}$/uD', $data['nom_centre'])
        || !preg_match('/^.{1,255}$/uD', $data['adresse_centre'])) {
        sendJsonResponse(['erreur' => 'Le nom est limité à 100 caractères et l’adresse à 255.'], 422);
    }

    $inseeCode = $data['code_insee'];
    if (!preg_match('/^[0-9]{5}$/D', $inseeCode)) {
        sendJsonResponse(['erreur' => 'Le code INSEE doit contenir 5 chiffres.'], 422);
    }

    $latitude = $data['latitude_centre'] ?? null;
    $longitude = $data['longitude_centre'] ?? null;

    if (!is_numeric($latitude) || abs((float) $latitude) > 90
        || !is_numeric($longitude) || abs((float) $longitude) > 180) {
        sendJsonResponse(['erreur' => 'La latitude ou la longitude est invalide.'], 422);
    }

    $maxCapacity = parseInteger($data['capacite_max'] ?? null, 1);
    $availableSpots = parseInteger($data['places_disponibles'] ?? null, 0);

    if ($maxCapacity === false || $availableSpots === false || $availableSpots > $maxCapacity) {
        sendJsonResponse(['erreur' => 'La capacité doit être positive et les places comprises entre 0 et la capacité.'], 422);
    }

    $centerStatus = $data['etat_centre'];
    if (!in_array($centerStatus, ['OUVERT', 'FERME', 'COMPLET'], true)) {
        sendJsonResponse(['erreur' => 'L’état du centre est invalide.'], 422);
    }

    if ($centerStatus === 'OUVERT' && $availableSpots === 0) {
        $centerStatus = 'COMPLET';
    }

    if ($centerStatus === 'COMPLET' && $availableSpots > 0) {
        sendJsonResponse(['erreur' => 'Un centre complet doit avoir 0 place disponible.'], 422);
    }

    $parameters = [
        'nom_centre' => $data['nom_centre'],
        'adresse_centre' => $data['adresse_centre'],
        'code_insee' => $inseeCode,
        'latitude_centre' => (float) $latitude,
        'longitude_centre' => (float) $longitude,
        'capacite_max' => $maxCapacity,
        'places_disponibles' => $availableSpots,
        'etat_centre' => $centerStatus
    ];

    foreach ($serviceFields as $serviceField) {
        $value = $data[$serviceField] ?? false;
        if (!in_array($value, [true, false, 1, 0], true)) {
            sendJsonResponse(['erreur' => 'Une option du centre est invalide.'], 422);
        }
        $parameters[$serviceField] = (int) $value;
    }

    $statement = $pdo->prepare('SELECT 1 FROM COMMUNE WHERE code_insee = ?');
    $statement->execute([$inseeCode]);

    if (!$statement->fetchColumn()) {
        sendJsonResponse(['erreur' => 'Aucune commune enregistrée ne correspond à ce code INSEE.'], 422);
    }

    if ($method === 'POST') {
        $statement = $pdo->prepare('
            INSERT INTO CENTRE (
                nom_centre, adresse_centre, code_insee, latitude_centre, longitude_centre,
                capacite_max, places_disponibles, etat_centre,
                acces_pmr, accueil_animaux, sanitaires, restauration
            ) VALUES (
                :nom_centre, :adresse_centre, :code_insee, :latitude_centre, :longitude_centre,
                :capacite_max, :places_disponibles, :etat_centre,
                :acces_pmr, :accueil_animaux, :sanitaires, :restauration
            )
        ');
        $statement->execute($parameters);

        sendJsonResponse(['ok' => true, 'id_centre' => (int) $pdo->lastInsertId()], 201);
    }

    $centerId = parseInteger($data['id_centre'] ?? null, 1);
    if ($centerId === false) {
        sendJsonResponse(['erreur' => 'L’identifiant du centre est invalide.'], 422);
    }

    $parameters['id_centre'] = $centerId;
    $statement = $pdo->prepare('
        UPDATE CENTRE
        SET nom_centre = :nom_centre, adresse_centre = :adresse_centre,
            code_insee = :code_insee, latitude_centre = :latitude_centre,
            longitude_centre = :longitude_centre, capacite_max = :capacite_max,
            places_disponibles = :places_disponibles, etat_centre = :etat_centre,
            acces_pmr = :acces_pmr, accueil_animaux = :accueil_animaux,
            sanitaires = :sanitaires, restauration = :restauration,
            date_maj_centre = CURRENT_TIMESTAMP
        WHERE id_centre = :id_centre
    ');
    $statement->execute($parameters);

    if ($statement->rowCount() === 0) {
        $statement = $pdo->prepare('SELECT 1 FROM CENTRE WHERE id_centre = ?');
        $statement->execute([$centerId]);
        if (!$statement->fetchColumn()) {
            sendJsonResponse(['erreur' => 'Ce centre n’existe plus.'], 404);
        }
    }

    sendJsonResponse(['ok' => true, 'id_centre' => $centerId]);
} catch (Throwable $error) {
    error_log($error->getMessage());
    sendJsonResponse(['erreur' => 'Impossible de traiter la demande pour les centres.'], 500);
}
