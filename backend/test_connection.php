<?php

try {
    $pdo = require __DIR__ . '/database_connection.php';
    assert($pdo instanceof PDO);
    $pdo->query('SELECT 1');
    echo "Connexion réussie à la base refuge.\n";
} catch (Throwable $e) {
    echo "Erreur : " . $e->getMessage() . "\n";
}