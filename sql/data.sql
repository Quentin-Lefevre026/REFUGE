SET NAMES utf8mb4;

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
    ('80620', 'Péronne',             '80200', 49.930000, 2.935600);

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
    );

INSERT INTO PARAMETRE (
    cle_parametre, valeur_parametre, description_parametre
) VALUES (
    'seuil_anciennete', '24', 'Délai en heures avant de signaler les informations anciennes d’un centre.'
);

-- 4 centres initiaux
INSERT INTO CENTRE (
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

-- 46 centres supplémentaires
INSERT INTO CENTRE (
    code_insee, nom_centre, adresse_centre, latitude_centre, longitude_centre,
    capacite_max, places_disponibles, etat_centre,
    acces_pmr, accueil_animaux, sanitaires, restauration, date_maj_centre
) VALUES
    (
        '80021', 'Espace Jules-Verne', '18 boulevard des Voyageurs', 49.892680, 2.301970,
        240, 125, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 28 HOUR
    ),
    (
        '80021', 'Halle des Maraîchers', '7 passage des Nénuphars', 49.901340, 2.297360,
        130, 0, 'FERME', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 3 HOUR
    ),
    (
        '80021', 'Salle polyvalente du Belvédère', '31 avenue des Quatre-Vents', 49.890520, 2.279240,
        110, 110, 'OUVERT', FALSE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 7 MINUTE
    ),

    (
        '80489', 'Gymnase des Aiguillages', '9 rue des Traverses', 49.869520, 2.354810,
        150, 48, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 22 MINUTE
    ),
    (
        '80489', 'Foyer des Cheminots', '4 place du Sémaphore', 49.872530, 2.359630,
        70, 0, 'COMPLET', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 46 MINUTE
    ),
    (
        '80489', 'Salle de la Passerelle', '16 allée des Ateliers', 49.870840, 2.362910,
        95, 31, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 80 MINUTE
    ),

    (
        '80160', 'Salle des Saules', '8 rue du Pré fleuri', 49.863210, 2.341830,
        60, 21, 'OUVERT', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 9 MINUTE
    ),
    (
        '80160', 'Pavillon des Vignes', '3 chemin du Pressoir', 49.860640, 2.346110,
        45, 0, 'FERME', FALSE, TRUE, FALSE, FALSE, CURRENT_TIMESTAMP - INTERVAL 36 HOUR
    ),

    (
        '80131', 'Espace des Étangs', '14 rue des Libellules', 49.847150, 2.387620,
        120, 54, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 15 MINUTE
    ),
    (
        '80131', 'Gymnase du Val fleuri', '6 impasse des Pommiers', 49.843920, 2.393240,
        140, 0, 'FERME', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 4 HOUR
    ),
    (
        '80131', 'Maison des associations du Marais', '2 sente des Roseaux', 49.844610, 2.388540,
        55, 14, 'OUVERT', FALSE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 25 HOUR
    ),

    (
        '80725', 'Salle des Marronniers', '10 avenue des Feuillages', 49.871840, 2.246980,
        100, 77, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 11 MINUTE
    ),
    (
        '80725', 'Gymnase des Deux-Rives', '22 rue du Petit-Pont', 49.868740, 2.240570,
        155, 0, 'COMPLET', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 27 MINUTE
    ),
    (
        '80725', 'Espace du Moulin', '1 allée de la Roue', 49.869680, 2.245150,
        80, 40, 'OUVERT', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 125 MINUTE
    ),

    (
        '80674', 'Salle des Bateliers', '19 quai des Barques', 49.899210, 2.318850,
        85, 32, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 50 MINUTE
    ),
    (
        '80674', 'Foyer des Bleuets', '11 rue des Fleurs sauvages', 49.902460, 2.323510,
        50, 0, 'COMPLET', FALSE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 34 MINUTE
    ),

    (
        '80164', 'Gymnase de la Prairie', '13 chemin des Alouettes', 49.889080, 2.346580,
        160, 91, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 6 MINUTE
    ),
    (
        '80164', 'Maison du Verger', '6 rue des Cerisiers blancs', 49.886610, 2.341320,
        75, 0, 'FERME', FALSE, TRUE, FALSE, FALSE, CURRENT_TIMESTAMP - INTERVAL 390 MINUTE
    ),

    (
        '80632', 'Salle des Trois-Ponts', '2 allée des Meuniers', 49.883250, 2.240640,
        90, 35, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 41 MINUTE
    ),
    (
        '80632', 'Espace du Prieuré', '17 rue des Arches', 49.880740, 2.245910,
        70, 1, 'OUVERT', FALSE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 8 MINUTE
    ),

    (
        '80724', 'Gymnase de la Selle', '25 avenue des Rives', 49.862170, 2.242830,
        145, 67, 'OUVERT', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 95 MINUTE
    ),
    (
        '80724', 'Salle du Lavoir', '4 passage des Lavandières', 49.859210, 2.238350,
        55, 0, 'COMPLET', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 30 MINUTE
    ),

    (
        '80261', 'Halle du Plateau', '15 rue des Champs dorés', 49.848020, 2.270610,
        115, 23, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 25 MINUTE
    ),
    (
        '80261', 'Foyer du Bois clair', '9 sente des Merisiers', 49.845010, 2.266150,
        50, 0, 'FERME', FALSE, FALSE, FALSE, TRUE, CURRENT_TIMESTAMP - INTERVAL 22 HOUR
    ),

    (
        '80010', 'Gymnase du Val de Noye', '7 boulevard des Peupliers', 49.758130, 2.365420,
        135, 86, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 16 MINUTE
    ),
    (
        '80010', 'Salle des Fontaines', '18 place des Sources', 49.755370, 2.360310,
        80, 22, 'OUVERT', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 32 HOUR
    ),

    (
        '80011', 'Maison de la Filature', '3 rue des Bobines', 49.928680, 2.203570,
        100, 58, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 17 MINUTE
    ),
    (
        '80011', 'Salle du Canal', '14 allée des Éclusiers', 49.925610, 2.198420,
        65, 0, 'FERME', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 6 HOUR
    ),

    (
        '80212', 'Espace des Cloîtres', '8 place des Enlumineurs', 49.908850, 2.514270,
        145, 103, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 24 MINUTE
    ),
    (
        '80212', 'Gymnase des Remparts', '20 rue du Bastion vert', 49.906480, 2.508720,
        190, 0, 'COMPLET', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 13 MINUTE
    ),
    (
        '80212', 'Foyer du Halage', '5 chemin du Martin-Pêcheur', 49.905910, 2.515820,
        60, 12, 'OUVERT', FALSE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 310 MINUTE
    ),

    (
        '80799', 'Salle des Coquelicots', '11 allée du Souvenir', 49.869760, 2.514740,
        110, 50, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 20 MINUTE
    ),
    (
        '80799', 'Maison des Tilleuls', '6 rue du Square fleuri', 49.866820, 2.520760,
        75, 0, 'FERME', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 40 HOUR
    ),

    (
        '80016', 'Gymnase des Ailes', '21 avenue des Aviateurs', 50.003170, 2.654810,
        210, 89, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 19 MINUTE
    ),
    (
        '80016', 'Salle des Glycines', '2 place du Kiosque', 49.999680, 2.649230,
        95, 0, 'COMPLET', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 32 MINUTE
    ),
    (
        '80016', 'Espace de l’Ancre', '10 quai des Saules', 50.001710, 2.646950,
        125, 36, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 26 HOUR
    ),

    (
        '80570', 'Halle de l’Avre', '23 rue des Rameurs', 49.773940, 2.486270,
        150, 61, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 28 MINUTE
    ),
    (
        '80570', 'Salle du Clos vert', '1 impasse des Haies', 49.770910, 2.481020,
        85, 0, 'FERME', FALSE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 8 HOUR
    ),

    (
        '80001', 'Gymnase des Canotiers', '17 boulevard du Rivage', 50.107650, 1.829450,
        220, 117, 'OUVERT', TRUE, TRUE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 14 MINUTE
    ),
    (
        '80001', 'Espace des Poètes', '9 place des Écrivains', 50.104280, 1.837530,
        130, 42, 'OUVERT', TRUE, FALSE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 55 MINUTE
    ),
    (
        '80001', 'Foyer des Dunes', '26 avenue des Oyats', 50.102940, 1.831660,
        80, 0, 'COMPLET', FALSE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 21 MINUTE
    ),

    (
        '80253', 'Salle de la Citadelle', '12 rue des Sentinelles', 50.159050, 2.338420,
        120, 38, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 33 MINUTE
    ),
    (
        '80253', 'Maison des Arts du Val', '3 allée des Peintres', 50.156210, 2.344180,
        75, 0, 'FERME', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 90 MINUTE
    ),

    (
        '80561', 'Gymnase des Blés', '16 rue des Moissons', 49.648420, 2.570780,
        170, 82, 'OUVERT', TRUE, TRUE, TRUE, FALSE, CURRENT_TIMESTAMP - INTERVAL 31 MINUTE
    ),
    (
        '80561', 'Salle de la Roseraie', '8 square des Églantiers', 49.645360, 2.565290,
        85, 0, 'COMPLET', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 47 MINUTE
    ),

    (
        '80620', 'Espace des Fortifications', '4 place des Archers', 49.931620, 2.938410,
        160, 59, 'OUVERT', TRUE, FALSE, TRUE, TRUE, CURRENT_TIMESTAMP - INTERVAL 23 MINUTE
    );

COMMIT;
