<?php

declare(strict_types=1);

class MessageError extends RuntimeException
{
    public function __construct(string $message, int $status = 422)
    {
        parent::__construct($message, $status);
    }
}

function requireMessageAgent(PDO $pdo, ?int $agentId): int
{
    if (!$agentId) {
        throw new MessageError('Connecte-toi pour gérer les messages.', 401);
    }

    $statement = $pdo->prepare('SELECT role_agent FROM AGENT WHERE id_agent = ? AND compte_actif = TRUE');
    $statement->execute([$agentId]);
    if (!in_array($statement->fetchColumn(), ['AGENT', 'ADMIN'], true)) {
        throw new MessageError('Ce compte ne peut pas gérer les messages.', 403);
    }
    return $agentId;
}

function listMessages(PDO $pdo, bool $management = false): array
{
    $statement = $pdo->query("
        SELECT m.id_message, m.type_message, m.contenu_message, m.origine_message,
               m.date_publication, m.est_exercice_message, m.code_insee, m.id_zone, m.id_incident,
               c.nom_commune, z.libelle_zone, i.reference_incident,
               CASE WHEN m.id_incident IS NULL AND m.id_zone IS NULL THEN 1
                    WHEN i.etat_incident IN ('EN_COURS', 'MAITRISE')
                     AND i.id_incident_original IS NULL AND i.est_exercice_incident = TRUE
                     AND (m.id_zone IS NULL OR z.id_incident = i.id_incident) THEN 1
                    ELSE 0 END AS visible
        FROM MESSAGE m
        LEFT JOIN COMMUNE c ON c.code_insee = m.code_insee
        LEFT JOIN ZONE z ON z.id_zone = m.id_zone
        LEFT JOIN INCIDENT i ON i.id_incident = COALESCE(m.id_incident, z.id_incident)
        WHERE m.est_exercice_message = TRUE
        ORDER BY m.date_publication DESC, m.id_message DESC
    ");

    $messages = [];
    while ($message = $statement->fetch(PDO::FETCH_ASSOC)) {
        $message['visible'] = (bool) $message['visible'];
        if ($management || $message['visible']) {
            $messages[] = $message;
        }
    }
    return $messages;
}

function messageManagement(PDO $pdo): array
{
    $communes = $pdo->query('
        SELECT code_insee, nom_commune, code_postal
        FROM COMMUNE ORDER BY nom_commune, code_insee
    ')->fetchAll(PDO::FETCH_ASSOC);

    $targets = $pdo->query("
        SELECT i.id_incident, i.reference_incident, z.id_zone, z.libelle_zone
        FROM INCIDENT i LEFT JOIN ZONE z ON z.id_incident = i.id_incident
        WHERE i.etat_incident IN ('EN_COURS', 'MAITRISE')
          AND i.id_incident_original IS NULL AND i.est_exercice_incident = TRUE
        ORDER BY i.date_debut_incident DESC, i.id_incident DESC, z.id_zone
    ")->fetchAll(PDO::FETCH_ASSOC);

    return ['messages' => listMessages($pdo, true), 'communes' => $communes, 'cibles' => $targets];
}

function messageId(mixed $value): ?int
{
    if ($value === null || $value === '') {
        return null;
    }
    if (is_int($value) || is_string($value)) {
        $id = filter_var($value, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 2147483647]
        ]);
        if ($id !== false) {
            return $id;
        }
    }
    throw new MessageError('Identifiant invalide.');
}

function validateMessage(array $data): array
{
    $type = $data['type_message'] ?? null;
    if (!in_array($type, ['INFORMATION', 'RECOMMANDATION', 'ALERTE', 'CONSIGNE'], true)) {
        throw new MessageError('Choisis un type de message valide.');
    }

    $content = $data['contenu_message'] ?? null;
    $origin = $data['origine_message'] ?? null;
    if (!is_string($content) || !preg_match('/\S/u', $content) || strlen($content) > 65535) {
        throw new MessageError('Le contenu est vide ou trop long.');
    }
    if (!is_string($origin) || !preg_match('/\S/u', $origin)
        || !preg_match('/^[^\x00-\x1F]{1,100}$/uD', trim($origin))) {
        throw new MessageError('Précise l’origine du message en 100 caractères maximum.');
    }

    $code = $data['code_insee'] ?? null;
    if ($code === '') {
        $code = null;
    }
    if ($code !== null && (!is_string($code) || !preg_match('/^(?:[0-9]{2}|2[AB])[0-9]{3}$/D', $code))) {
        throw new MessageError('Le code INSEE est invalide.');
    }

    $zoneId = messageId($data['id_zone'] ?? null);
    $incidentId = messageId($data['id_incident'] ?? null);
    if ($code === null && $zoneId === null && $incidentId === null) {
        throw new MessageError('Sélectionne au moins une commune, une zone ou un incident.');
    }

    return [
        'id' => messageId($data['id_message'] ?? null),
        'type' => $type, 'content' => trim($content), 'origin' => trim($origin),
        'code' => $code, 'zone' => $zoneId, 'incident' => $incidentId
    ];
}

function checkMessageTargets(PDO $pdo, array $message): void
{
    if ($message['code'] !== null) {
        $statement = $pdo->prepare('SELECT code_insee FROM COMMUNE WHERE code_insee = ? FOR UPDATE');
        $statement->execute([$message['code']]);
        if (!$statement->fetchColumn()) {
            throw new MessageError('La commune sélectionnée est introuvable.');
        }
    }

    $incidentId = $message['incident'];
    if ($message['zone'] !== null) {
        $statement = $pdo->prepare('SELECT id_incident FROM ZONE WHERE id_zone = ? FOR UPDATE');
        $statement->execute([$message['zone']]);
        $parentId = $statement->fetchColumn();
        if ($parentId === false) {
            throw new MessageError('La zone sélectionnée est introuvable.');
        }
        if ($incidentId !== null && $incidentId !== (int) $parentId) {
            throw new MessageError('La zone ne fait pas partie de cet incident.');
        }
        $incidentId = (int) $parentId;
    }

    if ($incidentId !== null) {
        $statement = $pdo->prepare("
            SELECT id_incident FROM INCIDENT
            WHERE id_incident = ? AND etat_incident IN ('EN_COURS', 'MAITRISE')
              AND id_incident_original IS NULL AND est_exercice_incident = TRUE
            FOR UPDATE
        ");
        $statement->execute([$incidentId]);
        if (!$statement->fetchColumn()) {
            throw new MessageError('Cet incident est introuvable, terminé ou rattaché à un autre incident.', 409);
        }
    }
}

function saveMessage(PDO $pdo, array $message, int $agentId): array
{
    $values = [
        $message['type'], $message['content'], $message['origin'],
        $message['code'], $message['zone'], $message['incident']
    ];
    $id = $message['id'];
    $pdo->beginTransaction();
    try {
        checkMessageTargets($pdo, $message);
        if ($id === null) {
            $statement = $pdo->prepare('
                INSERT INTO MESSAGE (type_message, contenu_message, origine_message, code_insee,
                    id_zone, id_incident, id_agent, est_exercice_message)
                VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)
            ');
            $statement->execute([...$values, $agentId]);
            $id = (int) $pdo->lastInsertId();
        } else {
            $statement = $pdo->prepare('
                SELECT id_message, id_zone, id_incident FROM MESSAGE
                WHERE id_message = ? AND est_exercice_message = TRUE FOR UPDATE
            ');
            $statement->execute([$id]);
            $previous = $statement->fetch(PDO::FETCH_ASSOC);
            if (!$previous) {
                throw new MessageError('Ce message est introuvable.', 404);
            }
            $zone = messageId($previous['id_zone']);
            $incident = messageId($previous['id_incident']);
            if ($zone !== $message['zone'] || $incident !== $message['incident']) {
                checkMessageTargets($pdo, ['code' => null, 'zone' => $zone, 'incident' => $incident]);
            }
            $statement = $pdo->prepare('
                UPDATE MESSAGE SET type_message = ?, contenu_message = ?, origine_message = ?,
                    code_insee = ?, id_zone = ?, id_incident = ?
                WHERE id_message = ? AND est_exercice_message = TRUE
            ');
            $statement->execute([...$values, $id]);
        }
        $pdo->commit();
        return ['ok' => true, 'id_message' => $id];
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $error;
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
        throw new MessageError('Méthode non autorisée.', 405);
    }

    $management = ($_GET['gestion'] ?? '') === '1';
    $pdo = require __DIR__ . '/database_connection.php';
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
    $pdo->exec('SET NAMES utf8mb4');

    if ($management || $method !== 'GET') {
        session_start(['use_strict_mode' => true, 'read_and_close' => true]);
        $agentId = requireMessageAgent($pdo, $_SESSION['id_agent'] ?? null);
    }

    if ($method === 'GET') {
        $response = $management ? messageManagement($pdo) : listMessages($pdo);
    } else {
        $type = trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]);
        if (strtolower($type) !== 'application/json') {
            throw new MessageError('Le formulaire doit être envoyé en JSON.', 415);
        }
        $data = json_decode(file_get_contents('php://input'), true);
        if (!is_array($data)) {
            throw new MessageError('Le contenu JSON est invalide.', 400);
        }
        $message = validateMessage($data);
        if ($method === 'PUT' && $message['id'] === null) {
            throw new MessageError('Identifiant du message obligatoire pour une modification.');
        }
        $response = saveMessage($pdo, $message, $agentId);
        http_response_code($message['id'] === null ? 201 : 200);
    }
} catch (MessageError $error) {
    http_response_code($error->getCode());
    $response = ['erreur' => $error->getMessage()];
} catch (Throwable $error) {
    error_log($error->getMessage());
    http_response_code(500);
    $response = ['erreur' => 'Le service de messages est momentanément indisponible.'];
}
echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
