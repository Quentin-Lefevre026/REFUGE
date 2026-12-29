SET NAMES utf8mb4;

CREATE TEMPORARY TABLE CENTRE_IMPORT LIKE CENTRE;

START TRANSACTION;

INSERT INTO COMMUNE (
    code_insee, nom_commune, code_postal, latitude_commune, longitude_commune
) VALUES
    ('80021', 'Amiens',              '80000', 49.894100, 2.295700),
    ('80489', 'Longueau',            '80330', 49.870000, 2.357200),
    ('80160', 'Cagny',               '80330', 49.861900, 2.343700),
    ('80131', 'Boves',               '80440', 49.845400, 2.390600),
    ('80725', 'Salouël',             '80480', 49.870300, 2.243300),
    ('80674', 'Rivery',              '80136', 49.900800, 2.321500),
    ('80164', 'Camon',               '80450', 49.887900, 2.343800),
    ('80632', 'Pont-de-Metz',        '80480', 49.881600, 2.243500),
    ('80724', 'Saleux',              '80480', 49.860600, 2.240400),
    ('80261', 'Dury',                '80480', 49.846200, 2.268500),
    ('80010', 'Ailly-sur-Noye',      '80250', 49.756700, 2.362400),
    ('80011', 'Ailly-sur-Somme',     '80470', 49.927300, 2.200100),
    ('80212', 'Corbie',              '80800', 49.907700, 2.512000),
    ('80799', 'Villers-Bretonneux',  '80800', 49.868200, 2.518000),
    ('80016', 'Albert',              '80300', 50.001200, 2.651800),
    ('80570', 'Moreuil',             '80110', 49.772300, 2.483300),
    ('80001', 'Abbeville',           '80100', 50.105800, 1.834100),
    ('80253', 'Doullens',            '80600', 50.157400, 2.341200),
    ('80561', 'Montdidier',          '80500', 49.647000, 2.567000),
    ('80620', 'Péronne',             '80200', 49.930000, 2.935600)
ON DUPLICATE KEY UPDATE code_insee = code_insee;

INSERT INTO AGENT (
    nom_agent, prenom_agent, email_agent, mot_de_passe_hash, role_agent, compte_actif
) VALUES
    (
        'BERSON', 'Ethan', 'admin@refuge.test',
        '$2y$12$z6h7itIYP0gNB5AEDCam7u01JFWboxcj2vVf1yhc5l1A5eGpUl17C',
        'ADMIN', TRUE
    ),
    (
        'AKALIN', 'Deniz', 'agent@refuge.test',
        '$2y$12$hBwHizujXo7DhnGYkdY/COYqjs2e8DtQzlPBBZbiOJbPEyRWKwFzO',
        'AGENT', TRUE
    )
ON DUPLICATE KEY UPDATE id_agent = id_agent;

INSERT INTO PARAMETRE (
    cle_parametre, valeur_parametre, description_parametre
) VALUES (
    'seuil_anciennete', '24', 'Délai en heures avant de signaler les informations anciennes d’un centre.'
)
ON DUPLICATE KEY UPDATE cle_parametre = cle_parametre;

INSERT INTO CENTRE_IMPORT (
    code_insee, nom_centre, adresse_centre, latitude_centre, longitude_centre,
    capacite_max, places_disponibles, etat_centre,
    acces_pmr, accueil_animaux, sanitaires, restauration, date_maj_centre
) VALUES
    (
        '80021', 'Gymnase des Hortillons', '12 rue des Jardins flottants', 49.897890, 2.306210,
        180, 64, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 12 MINUTE
    ),
    (
        '80021', 'Salle du Beffroi', '5 place des Tisserands', 49.895420, 2.294130,
        90, 8, 'OUVERT', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 38 MINUTE
    ),
    (
        '80021', 'Maison de quartier des Érables', '24 allée du Fil bleu', 49.888260, 2.287940,
        65, 0, 'COMPLET', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 18 MINUTE
    ),
    (
        '80620', 'Salle des Grands-Prés', '19 chemin des Cygnes', 49.928670, 2.933280,
        90, 24, 'OUVERT', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 30 HOUR
    );

INSERT INTO CENTRE (
    code_insee, nom_centre, adresse_centre, latitude_centre, longitude_centre,
    capacite_max, places_disponibles, etat_centre,
    acces_pmr, accueil_animaux, sanitaires, restauration, date_maj_centre
)
SELECT
    ci.code_insee, ci.nom_centre, ci.adresse_centre, ci.latitude_centre, ci.longitude_centre,
    ci.capacite_max, ci.places_disponibles, ci.etat_centre,
    ci.acces_pmr, ci.accueil_animaux, ci.sanitaires, ci.restauration, ci.date_maj_centre
FROM CENTRE_IMPORT ci
LEFT JOIN CENTRE c ON c.code_insee = ci.code_insee AND c.nom_centre = ci.nom_centre
WHERE c.id_centre IS NULL;

COMMIT;

DROP TEMPORARY TABLE CENTRE_IMPORT;
