<?php

declare(strict_types=1);

const DUPLICATE_WINDOW_SECONDS = 2 * 60 * 60;

class IncidentError extends RuntimeException
{
    public array $duplicates;

    public function __construct(string $message, int $status = 422, array $duplicates = [])
    {
        parent::__construct($message, $status);
        $this->duplicates = $duplicates;
    }
}

function sendJsonResponse(array $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
}

function requireAgent(PDO $pdo): int
{
    session_start(['use_strict_mode' => true, 'read_and_close' => true]);
    if (empty($_SESSION['id_agent'])) {
        throw new IncidentError('Connecte-toi pour gérer les incidents.', 401);
    }

    $agentId = (int) $_SESSION['id_agent'];
    $statement = $pdo->prepare('SELECT role_agent FROM AGENT WHERE id_agent = ? AND compte_actif = TRUE');
    $statement->execute([$agentId]);
    if (!in_array($statement->fetchColumn(), ['AGENT', 'ADMIN'], true)) {
        throw new IncidentError('Ce compte ne peut pas gérer les incidents.', 403);
    }
    return $agentId;
}

function listIncidents(PDO $pdo, bool $management): array
{
    $filter = $management ? '' : "WHERE i.etat_incident <> 'TERMINE' AND i.id_incident_original IS NULL";
    $rows = $pdo->query("
        SELECT i.id_incident, i.reference_incident, i.type_incident, i.description_incident,
               i.date_debut_incident, i.niveau_incident, i.etat_incident,
               i.est_exercice_incident, i.id_incident_original,
               z.id_zone, z.libelle_zone, z.latitude_zone, z.longitude_zone, z.rayon_metres
        FROM INCIDENT i
        LEFT JOIN ZONE z ON z.id_incident = i.id_incident
        $filter
        ORDER BY i.date_debut_incident DESC, i.id_incident DESC, z.id_zone
    ");

    $incidents = [];
    $zones = [];
    while ($row = $rows->fetch(PDO::FETCH_ASSOC)) {
        $id = $row['id_incident'];
        if ($row['id_zone'] !== null) {
            $zones[] = [
                'id_zone' => $row['id_zone'], 'id_incident' => $id,
                'libelle_zone' => $row['libelle_zone'], 'latitude_zone' => (float) $row['latitude_zone'],
                'longitude_zone' => (float) $row['longitude_zone'], 'rayon_metres' => (int) $row['rayon_metres']
            ];
        }
        unset($row['id_zone'], $row['libelle_zone'], $row['latitude_zone'], $row['longitude_zone'], $row['rayon_metres']);
        $incidents[$id] = $row;
    }
    return ['incidents' => array_values($incidents), 'zones' => $zones];
}

function positiveInteger(mixed $value, string $label): int
{
    if (is_int($value) || is_string($value)) {
        $number = filter_var($value, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 2147483647]
        ]);
        if ($number !== false) {
            return $number;
        }
    }
    throw new IncidentError($label . ' doit être un entier positif.');
}

function optionalId(mixed $value): ?int
{
    return $value === null || $value === '' ? null : positiveInteger($value, 'L’identifiant');
}

function validateIncident(array $data): array
{
    $reference = $data['reference_incident'] ?? null;
    if (!is_string($reference) || !preg_match('/^[^\x00-\x1F]{1,20}$/uD', trim($reference))) {
        throw new IncidentError('La référence doit contenir entre 1 et 20 caractères.');
    }
    $description = $data['description_incident'] ?? '';
    if (!is_string($description) || strlen($description) > 65535) {
        throw new IncidentError('Description invalide ou trop longue.');
    }

    $type = $data['type_incident'] ?? null;
    $level = $data['niveau_incident'] ?? null;
    $state = $data['etat_incident'] ?? null;
    if (!in_array($type, ['FEU_FORET', 'FEU_URBAIN', 'FEU_INDUSTRIEL', 'AUTRE'], true)
        || !in_array($level, ['FAIBLE', 'MODERE', 'ELEVE', 'CRITIQUE'], true)
        || !in_array($state, ['EN_COURS', 'MAITRISE', 'TERMINE'], true)) {
        throw new IncidentError('Type, niveau ou état de l’incident invalide.');
    }

    $start = $data['date_debut_incident'] ?? '';
    if (!is_string($start) || !preg_match('/^[1-9]\d{3}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/D', $start)) {
        throw new IncidentError('Renseigne la date et l’heure de début.');
    }
    $start = str_replace('T', ' ', $start) . (strlen($start) === 16 ? ':00' : '');
    $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $start, new DateTimeZone('Europe/Paris'));
    if (!$date || $date->format('Y-m-d H:i:s') !== $start) {
        throw new IncidentError('Date ou heure de début invalide.');
    }

    $zone = $data['zone'] ?? null;
    if (!is_array($zone)) {
        throw new IncidentError('Une zone circulaire est obligatoire.');
    }
    $label = $zone['libelle_zone'] ?? '';
    if (!is_string($label) || !preg_match('/^[^\x00-\x1F]{0,100}$/uD', trim($label))) {
        throw new IncidentError('Le nom de la zone est limité à 100 caractères.');
    }
    $lat = $zone['latitude_zone'] ?? null;
    $lon = $zone['longitude_zone'] ?? null;
    if (!is_numeric($lat) || abs((float) $lat) > 90 || !is_numeric($lon) || abs((float) $lon) > 180) {
        throw new IncidentError('Les coordonnées de la zone sont invalides.');
    }
    $radius = positiveInteger($zone['rayon_metres'] ?? null, 'Le rayon en mètres');
    $id = optionalId($data['id_incident'] ?? null);
    $zoneId = optionalId($zone['id_zone'] ?? null);
    if ($id === null && $zoneId !== null) {
        throw new IncidentError('Un nouvel incident ne peut pas reprendre une zone existante.');
    }

    return [
        'id' => $id, 'zoneId' => $zoneId, 'reference' => trim($reference), 'type' => $type,
        'description' => trim($description), 'start' => $start, 'level' => $level, 'state' => $state,
        'label' => trim($label), 'lat' => (float) $lat, 'lon' => (float) $lon, 'radius' => $radius,
        'original' => optionalId($data['id_incident_original'] ?? null),
        'distinct' => ($data['confirmer_distinct'] ?? false) === true
    ];
}

function findDuplicates(PDO $pdo, array $incident): array
{
    $statement = $pdo->prepare("
        SELECT i.id_incident, i.reference_incident, i.date_debut_incident,
               z.libelle_zone, z.latitude_zone, z.longitude_zone, z.rayon_metres
        FROM INCIDENT i JOIN ZONE z ON z.id_incident = i.id_incident
        WHERE i.type_incident = ? AND i.etat_incident <> 'TERMINE'
          AND i.id_incident_original IS NULL
          AND ABS(TIMESTAMPDIFF(SECOND, i.date_debut_incident, ?)) <= ?
        ORDER BY i.date_debut_incident DESC
    ");
    $statement->execute([$incident['type'], $incident['start'], DUPLICATE_WINDOW_SECONDS]);

    $matches = [];
    foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $candidate) {
        $lat1 = deg2rad($incident['lat']);
        $lat2 = deg2rad((float) $candidate['latitude_zone']);
        $deltaLon = deg2rad($incident['lon'] - (float) $candidate['longitude_zone']);
        $a = sin(($lat2 - $lat1) / 2) ** 2 + cos($lat1) * cos($lat2) * sin($deltaLon / 2) ** 2;
        $distance = 2 * 6371000 * asin(sqrt(min(1, $a)));
        if ($distance <= $incident['radius'] + (int) $candidate['rayon_metres']) {
            $matches[$candidate['id_incident']] = $candidate;
        }
    }
    return $matches;
}

function saveIncident(PDO $pdo, array $incident, int $agentId): array
{
    $id = $incident['id'];
    $zoneId = $incident['zoneId'];
    $values = [
        $incident['reference'], $incident['type'], $incident['description'],
        $incident['start'], $incident['level'], $incident['state']
    ];
    if ($id === null) {
        $statement = $pdo->prepare('SELECT id_incident FROM INCIDENT WHERE reference_incident = ?');
        $statement->execute([$incident['reference']]);
        if ($statement->fetchColumn()) {
            throw new IncidentError('Cette référence existe déjà. Modifie le signalement existant ou choisis une autre référence.', 409);
        }
        $original = $incident['original'];
        if ($original !== null && ($incident['distinct'] || $incident['state'] === 'TERMINE')) {
            throw new IncidentError('Choix de rattachement invalide.');
        }
        if ($incident['state'] !== 'TERMINE' && !$incident['distinct']) {
            $matches = findDuplicates($pdo, $incident);
            if ($original !== null && !isset($matches[$original])) {
                throw new IncidentError('L’incident choisi n’est plus disponible. Vérifie le signalement.', 409);
            }
            if ($original === null && $matches) {
                throw new IncidentError('Un incident similaire existe déjà. Précise ton choix.', 409, array_values($matches));
            }
        }
        $statement = $pdo->prepare('
            INSERT INTO INCIDENT (reference_incident, type_incident, description_incident,
                date_debut_incident, niveau_incident, etat_incident, id_agent, est_exercice_incident, id_incident_original)
            VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?)
        ');
        $statement->execute([...$values, $agentId, $original]);
        $id = (int) $pdo->lastInsertId();
    } else {
        $statement = $pdo->prepare('SELECT id_incident FROM INCIDENT WHERE id_incident = ? FOR UPDATE');
        $statement->execute([$id]);
        if (!$statement->fetchColumn()) {
            throw new IncidentError('Cet incident n’existe plus.', 404);
        }
        $statement = $pdo->prepare('SELECT id_zone FROM ZONE WHERE id_incident = ? FOR UPDATE');
        $statement->execute([$id]);
        $zoneIds = array_map('intval', $statement->fetchAll(PDO::FETCH_COLUMN));
        if (($zoneId !== null || $zoneIds) && !in_array($zoneId, $zoneIds, true)) {
            throw new IncidentError('La zone ne correspond pas à cet incident. Recharge la liste.', 409);
        }
        $statement = $pdo->prepare('
            UPDATE INCIDENT SET reference_incident = ?, type_incident = ?, description_incident = ?,
                date_debut_incident = ?, niveau_incident = ?, etat_incident = ? WHERE id_incident = ?
        ');
        $statement->execute([...$values, $id]);
    }

    $zoneValues = [$incident['label'], $incident['lat'], $incident['lon'], $incident['radius'], $id];
    if ($zoneId === null) {
        $statement = $pdo->prepare('
            INSERT INTO ZONE (libelle_zone, latitude_zone, longitude_zone, rayon_metres, id_incident)
            VALUES (?, ?, ?, ?, ?)
        ');
        $statement->execute($zoneValues);
        $zoneId = (int) $pdo->lastInsertId();
    } else {
        $statement = $pdo->prepare('
            UPDATE ZONE SET libelle_zone = ?, latitude_zone = ?, longitude_zone = ?, rayon_metres = ?
            WHERE id_incident = ? AND id_zone = ?
        ');
        $statement->execute([...$zoneValues, $zoneId]);
    }
    return ['ok' => true, 'id_incident' => $id, 'id_zone' => $zoneId];
}

function writeIncident(PDO $pdo, array $incident, int $agentId): array
{
    if ((int) $pdo->query("SELECT GET_LOCK('refuge.incidents', 3)")->fetchColumn() !== 1) {
        throw new IncidentError('Un enregistrement est en cours. Réessaie dans quelques secondes.', 503);
    }
    try {
        $pdo->beginTransaction();
        $result = saveIncident($pdo, $incident, $agentId);
        $pdo->commit();
        return $result;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
    } finally {
        $pdo->query("SELECT RELEASE_LOCK('refuge.incidents')");
    }
}

if (PHP_SAPI === 'cli') {
    return;
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if (!in_array($method, ['GET', 'POST', 'PUT'], true)) {
        header('Allow: GET, POST, PUT');
        throw new IncidentError('Méthode non autorisée.', 405);
    }

    $pdo = require __DIR__ . '/database_connection.php';
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
    $pdo->exec('SET NAMES utf8mb4');
    if ($method === 'GET') {
        $management = ($_GET['gestion'] ?? '') === '1';
        if ($management) {
            requireAgent($pdo);
        }
        sendJsonResponse(listIncidents($pdo, $management));
    } else {
        $agentId = requireAgent($pdo);
        $contentType = explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0];
        if (strtolower(trim($contentType)) !== 'application/json') {
            throw new IncidentError('Le formulaire doit être envoyé en JSON.', 415);
        }
        $data = json_decode(file_get_contents('php://input'), true);
        if (!is_array($data)) {
            throw new IncidentError('Le contenu JSON est invalide.', 400);
        }
        $incident = validateIncident($data);
        if ($method === 'PUT' && $incident['id'] === null) {
            throw new IncidentError('Identifiant de l’incident obligatoire pour une modification.');
        }
        $result = writeIncident($pdo, $incident, $agentId);
        sendJsonResponse($result, $incident['id'] === null ? 201 : 200);
    }
} catch (IncidentError $error) {
    $body = ['erreur' => $error->getMessage()];
    if ($error->duplicates) {
        $body['doublons'] = $error->duplicates;
    }
    sendJsonResponse($body, $error->getCode());
} catch (Throwable $error) {
    if ($error instanceof PDOException && (int) ($error->errorInfo[1] ?? 0) === 1062) {
        sendJsonResponse(['erreur' => 'Cette référence existe déjà. Choisis une autre référence.'], 409);
    } else {
        error_log($error->getMessage());
        sendJsonResponse(['erreur' => 'Impossible de traiter les incidents pour le moment.'], 500);
    }
}
