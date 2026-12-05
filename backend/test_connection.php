<?php

try {
    $pdo = require __DIR__ . '/database_connection.php';

    if (!$pdo instanceof PDO) {
        throw new RuntimeException('connexion.php ne retourne pas un objet PDO.');
    }

    $pdo->query('SELECT 1');

    echo "Connexion réussie à la base refuge.\n";
} catch (Throwable $e) {
    fwrite(STDERR, "Échec de connexion : " . $e->getMessage() . "\n");
    exit(1);
}