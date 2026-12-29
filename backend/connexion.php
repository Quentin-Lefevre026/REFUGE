<?php

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function sendJsonResponse(array $data, int $statusCode = 200): void
{
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $method = $_SERVER['REQUEST_METHOD'];

    if (!in_array($method, ['GET', 'POST', 'DELETE'], true)) {
        header('Allow: GET, POST, DELETE');
        sendJsonResponse(['erreur' => 'Méthode non autorisée.'], 405);
    }

    session_start([
        'use_strict_mode' => true,
        'cookie_httponly' => true,
        'cookie_secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'cookie_samesite' => 'Lax'
    ]);

    if ($method === 'DELETE') {
        $_SESSION = [];
        $cookieParams = session_get_cookie_params();
        setcookie(session_name(), '', time() - 3600, $cookieParams['path'], $cookieParams['domain'], $cookieParams['secure'], true);
        session_destroy();
        sendJsonResponse(['ok' => true]);
    }

    if ($method === 'GET' && !isset($_SESSION['id_agent'])) {
        sendJsonResponse(['connecte' => false]);
    }

    $pdo = require __DIR__ . '/database_connection.php';

    if ($method === 'GET') {
        $statement = $pdo->prepare('
            SELECT id_agent, nom_agent, prenom_agent, email_agent, role_agent
            FROM AGENT
            WHERE id_agent = ? AND compte_actif = TRUE
        ');
        $statement->execute([$_SESSION['id_agent']]);
        $agent = $statement->fetch(PDO::FETCH_ASSOC);

        if (!$agent) {
            unset($_SESSION['id_agent']);
            sendJsonResponse(['connecte' => false]);
        }

        sendJsonResponse(['connecte' => true, 'agent' => $agent]);
    }

    $contentType = explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0];
    if (strtolower(trim($contentType)) !== 'application/json') {
        sendJsonResponse(['erreur' => 'Le formulaire doit être envoyé en JSON.'], 415);
    }

    $data = json_decode(file_get_contents('php://input'), true);

    if (!is_array($data) || !is_string($data['email'] ?? null)
        || !is_string($data['mot_de_passe'] ?? null)) {
        sendJsonResponse(['erreur' => 'Adresse e-mail et mot de passe requis.'], 400);
    }

    $statement = $pdo->prepare('
        SELECT id_agent, nom_agent, prenom_agent, email_agent, role_agent, mot_de_passe_hash
        FROM AGENT
        WHERE email_agent = ? AND compte_actif = TRUE
    ');
    $statement->execute([trim($data['email'])]);
    $agent = $statement->fetch(PDO::FETCH_ASSOC);

    if (!$agent || !password_verify($data['mot_de_passe'], $agent['mot_de_passe_hash'])) {
        sendJsonResponse(['erreur' => 'Adresse e-mail ou mot de passe incorrect.'], 401);
    }

    session_regenerate_id(true);
    $_SESSION['id_agent'] = (int) $agent['id_agent'];
    unset($agent['mot_de_passe_hash']);

    sendJsonResponse(['connecte' => true, 'agent' => $agent]);
} catch (Throwable $error) {
    error_log($error->getMessage());
    sendJsonResponse(['erreur' => 'La connexion est momentanément indisponible.'], 500);
}
