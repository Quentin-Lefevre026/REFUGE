CREATE TABLE COMMUNE (
    code_insee         CHAR(5)       NOT NULL,
    nom_commune        VARCHAR(100)  NOT NULL,
    code_postal        CHAR(5)       NOT NULL,
    latitude_commune   DECIMAL(9,6)  NOT NULL,
    longitude_commune  DECIMAL(9,6)  NOT NULL,
    CONSTRAINT pk_commune PRIMARY KEY (code_insee),
    CONSTRAINT chk_commune_lat CHECK (latitude_commune BETWEEN -90 AND 90),
    CONSTRAINT chk_commune_long CHECK (longitude_commune BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE AGENT (
    id_agent           INT           NOT NULL AUTO_INCREMENT,
    nom_agent          VARCHAR(50)   NOT NULL,
    prenom_agent       VARCHAR(50)   NOT NULL,
    email_agent        VARCHAR(150)  NOT NULL,
    mot_de_passe_hash  VARCHAR(255)  NOT NULL,
    role_agent         VARCHAR(10)   NOT NULL DEFAULT 'AGENT',
    compte_actif       BOOLEAN       NOT NULL DEFAULT TRUE,
    CONSTRAINT pk_agent PRIMARY KEY (id_agent),
    CONSTRAINT uq_agent_email UNIQUE (email_agent),
    CONSTRAINT chk_agent_role CHECK (role_agent IN ('AGENT', 'ADMIN'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE PARAMETRE (
    cle_parametre          VARCHAR(50)   NOT NULL,
    valeur_parametre       VARCHAR(255)  NOT NULL,
    description_parametre  VARCHAR(255),
    CONSTRAINT pk_parametre PRIMARY KEY (cle_parametre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE CENTRE (
    id_centre           INT           NOT NULL AUTO_INCREMENT,
    nom_centre          VARCHAR(100)  NOT NULL,
    adresse_centre      VARCHAR(255)  NOT NULL,
    latitude_centre     DECIMAL(9,6)  NOT NULL,
    longitude_centre    DECIMAL(9,6)  NOT NULL,
    capacite_max        INT           NOT NULL,
    places_disponibles  INT           NOT NULL,
    etat_centre         VARCHAR(10)   NOT NULL DEFAULT 'FERME',
    acces_pmr           BOOLEAN       NOT NULL DEFAULT FALSE,
    accueil_animaux     BOOLEAN       NOT NULL DEFAULT FALSE,
    sanitaires          BOOLEAN       NOT NULL DEFAULT FALSE,
    restauration        BOOLEAN       NOT NULL DEFAULT FALSE,
    date_maj_centre     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    code_insee          CHAR(5)       NOT NULL,
    CONSTRAINT pk_centre PRIMARY KEY (id_centre),
    CONSTRAINT fk_centre_commune FOREIGN KEY (code_insee) REFERENCES COMMUNE (code_insee),
    CONSTRAINT chk_centre_capacite CHECK (capacite_max > 0),
    CONSTRAINT chk_centre_places CHECK (places_disponibles BETWEEN 0 AND capacite_max),
    CONSTRAINT chk_centre_etat CHECK (etat_centre IN ('OUVERT', 'FERME', 'COMPLET')),
    CONSTRAINT chk_centre_lat CHECK (latitude_centre BETWEEN -90 AND 90),
    CONSTRAINT chk_centre_long CHECK (longitude_centre BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE INCIDENT (
    id_incident            INT           NOT NULL AUTO_INCREMENT,
    reference_incident     VARCHAR(20)   NOT NULL,
    type_incident          VARCHAR(20)   NOT NULL,
    description_incident   TEXT,
    date_debut_incident    DATETIME      NOT NULL,
    niveau_incident        VARCHAR(10)   NOT NULL,
    etat_incident          VARCHAR(10)   NOT NULL DEFAULT 'EN_COURS',
    est_exercice_incident  BOOLEAN       NOT NULL DEFAULT TRUE,
    id_agent               INT           NOT NULL,
    id_incident_original   INT,
    CONSTRAINT pk_incident PRIMARY KEY (id_incident),
    CONSTRAINT uq_incident_reference UNIQUE (reference_incident),
    CONSTRAINT fk_incident_agent FOREIGN KEY (id_agent) REFERENCES AGENT (id_agent),
    CONSTRAINT fk_incident_original FOREIGN KEY (id_incident_original) REFERENCES INCIDENT (id_incident),
    CONSTRAINT chk_incident_type CHECK (type_incident IN ('FEU_FORET', 'FEU_URBAIN', 'FEU_INDUSTRIEL', 'AUTRE')),
    CONSTRAINT chk_incident_niveau CHECK (niveau_incident IN ('FAIBLE', 'MODERE', 'ELEVE', 'CRITIQUE')),
    CONSTRAINT chk_incident_etat CHECK (etat_incident IN ('EN_COURS', 'MAITRISE', 'TERMINE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ZONE (
    id_zone         INT           NOT NULL AUTO_INCREMENT,
    libelle_zone    VARCHAR(100),
    latitude_zone   DECIMAL(9,6)  NOT NULL,
    longitude_zone  DECIMAL(9,6)  NOT NULL,
    rayon_metres    INT           NOT NULL,
    id_incident     INT           NOT NULL,
    CONSTRAINT pk_zone PRIMARY KEY (id_zone),
    CONSTRAINT fk_zone_incident FOREIGN KEY (id_incident) REFERENCES INCIDENT (id_incident),
    CONSTRAINT chk_zone_rayon CHECK (rayon_metres > 0),
    CONSTRAINT chk_zone_lat CHECK (latitude_zone BETWEEN -90 AND 90),
    CONSTRAINT chk_zone_long CHECK (longitude_zone BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE MESSAGE (
    id_message            INT           NOT NULL AUTO_INCREMENT,
    type_message          VARCHAR(15)   NOT NULL,
    contenu_message       TEXT          NOT NULL,
    origine_message       VARCHAR(100)  NOT NULL,
    date_publication      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    est_exercice_message  BOOLEAN       NOT NULL DEFAULT TRUE,
    id_agent              INT           NOT NULL,
    code_insee            CHAR(5),
    id_zone               INT,
    id_incident           INT,
    CONSTRAINT pk_message PRIMARY KEY (id_message),
    CONSTRAINT fk_message_agent FOREIGN KEY (id_agent) REFERENCES AGENT (id_agent),
    CONSTRAINT fk_message_commune FOREIGN KEY (code_insee) REFERENCES COMMUNE (code_insee),
    CONSTRAINT fk_message_zone FOREIGN KEY (id_zone) REFERENCES ZONE (id_zone),
    CONSTRAINT fk_message_incident FOREIGN KEY (id_incident) REFERENCES INCIDENT (id_incident),
    CONSTRAINT chk_message_type CHECK (type_message IN ('INFORMATION', 'RECOMMANDATION', 'ALERTE', 'CONSIGNE')),
    CONSTRAINT chk_message_cible CHECK (code_insee IS NOT NULL OR id_zone IS NOT NULL OR id_incident IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE HISTORIQUE (
    id_historique        INT           NOT NULL AUTO_INCREMENT,
    objet_modifie        VARCHAR(10)   NOT NULL,
    id_objet_modifie     INT           NOT NULL,
    nature_modification  VARCHAR(15)   NOT NULL,
    date_modification    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    detail_modification  VARCHAR(255),
    id_agent             INT           NOT NULL,
    CONSTRAINT pk_historique PRIMARY KEY (id_historique),
    CONSTRAINT fk_historique_agent FOREIGN KEY (id_agent) REFERENCES AGENT (id_agent),
    CONSTRAINT chk_historique_objet CHECK (objet_modifie IN ('CENTRE', 'INCIDENT', 'ZONE', 'MESSAGE')),
    CONSTRAINT chk_historique_nature CHECK (nature_modification IN ('CREATION', 'MODIFICATION', 'SUPPRESSION'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
