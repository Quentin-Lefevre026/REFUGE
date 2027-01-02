const byId = id => document.getElementById(id);
const template = id => byId(id).content.firstElementChild.cloneNode(true);
const jsonHeaders = { 'Content-Type': 'application/json' };

async function api(path, options = {}) {
    const response = await fetch(`../backend/${path}`, {
        credentials: 'same-origin',
        ...options,
        headers: { ...jsonHeaders, ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || body === null) {
        const error = new Error(body?.erreur || 'Le service est momentanément indisponible.');
        if (response.status === 409 && body?.doublons) error.duplicates = body.doublons;
        throw error;
    }
    return body;
}

function setError(form, message) {
    const target = form.querySelector('[data-error]');
    if (target) target.textContent = message || '';
}

function setText(target, value) {
    target.textContent = value ?? '';
}

function formatDate(value) {
    return value ? new Date(value.replace(' ', 'T')).toLocaleString('fr-FR') : 'Date inconnue';
}

function calculateDistance(origin, destination) {
    const radians = Math.PI / 180;
    const dLat = (destination[0] - origin[0]) * radians;
    const dLon = (destination[1] - origin[1]) * radians;
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(origin[0] * radians) * Math.cos(destination[0] * radians) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getCurrentAgent() {
    const result = await api('connexion.php');
    return result.connecte ? result.agent : null;
}

async function logout() {
    try {
        await api('connexion.php', { method: 'DELETE' });
    } finally {
        location.href = 'index.html';
    }
}

document.querySelectorAll('[data-logout]').forEach(button => button.addEventListener('click', logout));

async function initLogin() {
    const form = byId('login-form');
    form.addEventListener('submit', async event => {
        event.preventDefault();
        setError(form, '');
        const values = Object.fromEntries(new FormData(form));
        try {
            const result = await api('connexion.php', { method: 'POST', body: JSON.stringify(values) });
            location.href = result.agent.role_agent === 'ADMIN' ? 'espace-admin.html' : 'espace-agent.html';
        } catch (error) {
            byId('login-error').textContent = error.message;
        }
    });
}

async function geocode(query) {
    const url = new URL('https://data.geopf.fr/geocodage/search');
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '1');
    const response = await fetch(url);
    if (!response.ok) throw new Error('Le service de recherche est indisponible.');
    const data = await response.json();
    if (!data.features?.length) throw new Error('Adresse ou commune introuvable.');
    return {
        position: data.features[0].geometry.coordinates.slice().reverse(),
        inseeCode: data.features[0].properties.citycode || null
    };
}

const incidentLabels = {
    FEU_FORET: 'Feu de forêt', FEU_URBAIN: 'Feu urbain', FEU_INDUSTRIEL: 'Feu industriel', AUTRE: 'Autre',
    FAIBLE: 'Faible', MODERE: 'Modéré', ELEVE: 'Élevé', CRITIQUE: 'Critique',
    EN_COURS: 'En cours', MAITRISE: 'Maîtrisé', TERMINE: 'Terminé'
};

function incidentSummary(incident) {
    return [incident.type_incident, incident.niveau_incident, incident.etat_incident]
        .map(value => incidentLabels[value] || value).join(' · ');
}

const messageTypes = {
    INFORMATION: 'Information',
    RECOMMANDATION: 'Recommandation',
    ALERTE: 'Alerte',
    CONSIGNE: 'Consigne officielle'
};

function messageCard(message, management = false) {
    const card = template(management ? 'managed-message-template' : 'message-template');
    const targets = [];
    if (message.code_insee) targets.push(message.nom_commune || message.code_insee);
    if (message.id_zone) {
        const zone = message.libelle_zone || 'Zone n° ' + message.id_zone;
        const reference = !message.id_incident && message.reference_incident;
        targets.push(reference ? zone + ' (' + reference + ')' : zone);
    }
    if (message.id_incident) targets.push('Incident ' + message.reference_incident);
    card.dataset.kind = message.type_message;
    setText(card.querySelector('[data-type]'), messageTypes[message.type_message] || message.type_message);
    setText(card.querySelector('[data-target]'), targets.join(' · '));
    setText(card.querySelector('[data-content]'), message.contenu_message);
    setText(card.querySelector('[data-origin]'), 'Source : ' + message.origine_message + ' · ' + formatDate(message.date_publication));
    return card;
}

const communeContours = new Map();

async function communeContour(code) {
    if (!communeContours.has(code)) {
        const url = 'https://geo.api.gouv.fr/communes/' + encodeURIComponent(code) + '?format=geojson&geometry=contour';
        const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined;
        const request = fetch(url, { signal }).then(async response => {
            if (!response.ok) throw new Error('Commune indisponible.');
            const data = await response.json();
            const geometry = data.geometry || data.features?.[0]?.geometry;
            if (geometry?.type === 'Polygon' && geometry.coordinates?.length) return [geometry.coordinates];
            if (geometry?.type === 'MultiPolygon' && geometry.coordinates?.length) return geometry.coordinates;
            throw new Error('Contour communal indisponible.');
        }).catch(error => {
            communeContours.delete(code);
            throw error;
        });
        communeContours.set(code, request);
    }
    return communeContours.get(code);
}

function insideRing([latitude, longitude], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[j];
        if ((y1 > latitude) !== (y2 > latitude)
            && longitude < x1 + (x2 - x1) * (latitude - y1) / (y2 - y1)) inside = !inside;
    }
    return inside;
}

async function insideCommune(position, code) {
    const polygons = await communeContour(code);
    return polygons.some(([outer, ...holes]) =>
        insideRing(position, outer) && !holes.some(hole => insideRing(position, hole))
    );
}

async function initPublic() {
    const [centerData, initialIncidents, initialMessages] = await Promise.all([
        api('centres.php').catch(() => null),
        api('incidents.php').catch(() => null),
        api('messages.php').catch(() => null)
    ]);
    const map = window.L ? L.map('map').setView([49.894, 2.295], 7) : null;
    const layers = map ? L.layerGroup().addTo(map) : null;
    const incidentLayers = map ? L.layerGroup().addTo(map) : null;
    const centers = centerData || [];
    let messages = initialMessages;
    let incidentData = initialIncidents;
    let currentOrigin = null;
    let currentSector = null;

    if (map) {
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);
    } else {
        byId('map').textContent = 'Carte indisponible.';
    }

    function renderResults(origin = null, sector = null) {
        currentOrigin = origin;
        currentSector = sector;
        const results = byId('centres');
        let availableCenters = centers.filter(center => center.etat_centre === 'OUVERT' && Number(center.places_disponibles) > 0);
        if (origin) {
            availableCenters = availableCenters.filter(center => calculateDistance(origin, [center.latitude_centre, center.longitude_centre]) <= 50000);
            availableCenters.sort((a, b) => calculateDistance(origin, [a.latitude_centre, a.longitude_centre]) - calculateDistance(origin, [b.latitude_centre, b.longitude_centre]));
        }
        results.replaceChildren();
        availableCenters.forEach(center => {
            const card = template('centre-card-template');
            setText(card.querySelector('[data-name]'), center.nom_centre);
            setText(card.querySelector('[data-address]'), `${center.adresse_centre}, ${center.code_postal} ${center.nom_commune}`);
            setText(card.querySelector('[data-status]'), center.etat_centre);
            setText(card.querySelector('[data-places]'), `${center.places_disponibles} places disponibles sur ${center.capacite_max}`);
            setText(card.querySelector('[data-distance]'), origin ? ` · ${(calculateDistance(origin, [center.latitude_centre, center.longitude_centre]) / 1000).toFixed(1)} km` : '');
            const services = [center.acces_pmr && 'PMR', center.accueil_animaux && 'Animaux', center.sanitaires && 'Sanitaires', center.restauration && 'Restauration'].filter(Boolean).join(' · ');
            setText(card.querySelector('[data-services]'), services);
            setText(card.querySelector('[data-updated]'), `Dernière mise à jour : ${formatDate(center.date_maj_centre)}`);
            card.querySelector('[data-stale]').hidden = !center.information_ancienne;
            card.querySelector('[data-details]').addEventListener('click', () => showCenterDetails(center));
            results.append(card);
        });
        if (!centerData) results.textContent = 'Les centres sont momentanément indisponibles.';
        else if (!availableCenters.length) results.textContent = 'Aucun centre ouvert avec des places disponibles.';

        if (layers) {
            layers.clearLayers();
            centers.forEach(center => {
                const color = { OUVERT: '#16865c', COMPLET: '#d97706', FERME: '#64748b' }[center.etat_centre];
                const label = document.createTextNode(`${center.nom_centre} — ${center.etat_centre}`);
                L.circleMarker([center.latitude_centre, center.longitude_centre], { radius: 8, color: '#ffffff', weight: 2, fillOpacity: 1, fillColor: color })
                    .addTo(layers).bindTooltip(label).on('click', () => showCenterDetails(center));
            });
            if (origin) L.circleMarker(origin, { radius: 6, color: '#174d93' }).addTo(layers).bindTooltip('Position de recherche');
        }
        allSectors = false;
        renderMessages();
    }

    function showCenterDetails(center) {
        const details = byId('centre-details');
        details.replaceChildren();
        const title = document.createElement('h2');
        title.textContent = center.nom_centre;
        details.append(title);
        [
            ['Adresse', `${center.adresse_centre}, ${center.code_postal} ${center.nom_commune}`],
            ['État', center.etat_centre],
            ['Places disponibles', `${center.places_disponibles} / ${center.capacite_max}`],
            ['Accès PMR', Number(center.acces_pmr) ? 'Oui' : 'Non'],
            ['Accueil des animaux', Number(center.accueil_animaux) ? 'Oui' : 'Non'],
            ['Sanitaires', Number(center.sanitaires) ? 'Oui' : 'Non'],
            ['Restauration', Number(center.restauration) ? 'Oui' : 'Non'],
            ['Mise à jour', formatDate(center.date_maj_centre)]
        ].forEach(([label, value]) => {
            const paragraph = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = `${label} : `;
            paragraph.append(strong, document.createTextNode(value));
            details.append(paragraph);
        });
        byId('centre-dialog').showModal();
    }

    const toggle = byId('all-messages');
    let allSectors = false;
    let messageVersion = 0;
    let partial = false;

    toggle.addEventListener('click', () => {
        allSectors = !allSectors;
        renderMessages();
    });

    async function renderMessages() {
        const version = ++messageVersion;
        const list = byId('messages');
        const status = byId('message-scope');
        const count = byId('message-count');
        const origin = currentOrigin;
        const filtered = Boolean(origin && !allSectors);
        toggle.hidden = !origin || !messages;
        setText(toggle, filtered ? 'Tous les secteurs' : 'Mon secteur');
        setText(count, '');
        setText(status, '');
        if (!messages) return setText(list, 'Les messages sont momentanément indisponibles.');

        const communes = new Set();
        let incomplete = false;
        if (filtered && currentSector) {
            communes.add(String(currentSector));
        } else if (filtered) {
            const codes = new Set(messages.map(message => message.code_insee).filter(Boolean));
            if (codes.size) {
                list.replaceChildren();
                setText(status, 'Recherche des messages de ta commune…');
                await Promise.all([...codes].map(async code => {
                    try {
                        if (await insideCommune(origin, code)) communes.add(String(code));
                    } catch {
                        incomplete = true;
                    }
                }));
                if (version !== messageVersion) return;
            }
        }

        const zones = (incidentData?.zones || []).filter(zone => filtered &&
            calculateDistance(origin, [zone.latitude_zone, zone.longitude_zone]) <= Number(zone.rayon_metres)
        );
        const relevant = messages.filter(message => !filtered
            || (message.code_insee && communes.has(String(message.code_insee)))
            || zones.some(zone =>
                (message.id_zone && Number(zone.id_zone) === Number(message.id_zone))
                || (message.id_incident && Number(zone.id_incident) === Number(message.id_incident))
            )
        );
        partial = incomplete || (filtered && !incidentData && messages.some(m => m.id_zone || m.id_incident));
        setText(status, partial ? 'Filtrage partiel. Recherche une commune ou consulte tous les secteurs.'
            : filtered ? 'Mon secteur' : 'Tous les secteurs');
        setText(count, partial ? '' : relevant.length);
        list.replaceChildren(...relevant.map(message => messageCard(message)));
        if (!relevant.length && !partial) {
            setText(list, filtered ? 'Aucun message publié pour ce secteur.' : 'Aucun message publié.');
        }
    }

    function renderIncidents() {
        const list = byId('incidents');
        incidentLayers?.clearLayers();
        list.replaceChildren();
        if (!incidentData) return setText(list, 'Les incidents sont momentanément indisponibles.');

        const colors = { FAIBLE: '#b7791f', MODERE: '#d97706', ELEVE: '#dc2626', CRITIQUE: '#991b1b' };
        for (const incident of incidentData.incidents) {
            if (incident.etat_incident === 'TERMINE' || incident.id_incident_original) continue;
            const card = template('incident-template');
            setText(card.querySelector('[data-reference]'), incident.reference_incident);
            setText(card.querySelector('[data-severity]'), incidentSummary(incident));
            setText(card.querySelector('[data-description]'), incident.description_incident);
            const zones = incidentData.zones.filter(zone => Number(zone.id_incident) === Number(incident.id_incident));
            for (const zone of zones) {
                const place = zone.libelle_zone || 'Zone du signalement';
                const info = document.createElement('p');
                setText(info, `${place} · rayon de ${zone.rayon_metres} m`);
                card.append(info);
                if (!map) continue;

                const circle = L.circle([Number(zone.latitude_zone), Number(zone.longitude_zone)], {
                    radius: Number(zone.rayon_metres), color: colors[incident.niveau_incident], fillOpacity: 0.18
                }).addTo(incidentLayers);
                const label = `${incident.reference_incident} · ${place} · ${incidentSummary(incident)} · EXERCICE SAE`;
                circle.bindTooltip(document.createTextNode(label));
                const locate = document.createElement('button');
                locate.type = 'button';
                locate.className = 'secondary';
                setText(locate, 'Voir sur la carte');
                locate.addEventListener('click', () => {
                    map.fitBounds(circle.getBounds(), { padding: [24, 24], maxZoom: 16 });
                    byId('map').scrollIntoView({ block: 'center' });
                });
                card.append(locate);
            }
            list.append(card);
        }
        if (!list.childElementCount) list.textContent = 'Aucun incident en cours.';
    }

    let refreshing = false;
    async function refreshPublic() {
        if (document.hidden || refreshing) return;
        refreshing = true;
        try {
            const [nextIncidents, nextMessages] = await Promise.all([
                api('incidents.php').catch(() => null),
                api('messages.php').catch(() => null)
            ]);
            const incidentsChanged = JSON.stringify(nextIncidents) !== JSON.stringify(incidentData);
            const messagesChanged = JSON.stringify(nextMessages) !== JSON.stringify(messages);
            if (incidentsChanged) {
                incidentData = nextIncidents;
                renderIncidents();
            }
            if (incidentsChanged || messagesChanged || partial) {
                messages = nextMessages;
                await renderMessages();
            }
        } finally {
            refreshing = false;
        }
    }

    let searchVersion = 0;
    byId('search-form').addEventListener('submit', async event => {
        event.preventDefault();
        const version = ++searchVersion;
        const query = new FormData(event.currentTarget).get('query').trim();
        if (!query) {
            setText(byId('search-status'), '');
            return renderResults();
        }
        try {
            const result = await geocode(query);
            if (version !== searchVersion) return;
            map?.setView(result.position, 12);
            renderResults(result.position, result.inseeCode);
            byId('search-status').textContent = 'Centres disponibles à proximité, triés par distance approximative.';
        } catch (error) {
            if (version === searchVersion) byId('search-status').textContent = error.message;
        }
    });

    byId('use-position').addEventListener('click', () => {
        const version = ++searchVersion;
        if (!navigator.geolocation) return setText(byId('search-status'), 'Position indisponible sur cet appareil.');
        navigator.geolocation.getCurrentPosition(position => {
            if (version !== searchVersion) return;
            const origin = [position.coords.latitude, position.coords.longitude];
            map?.setView(origin, 12);
            renderResults(origin);
            byId('search-status').textContent = 'Position utilisée pour cette recherche.';
        }, () => {
            if (version !== searchVersion) return;
            byId('search-status').textContent = 'Position indisponible ou autorisation refusée.';
        });
    });

    document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => byId('centre-dialog').close()));
    renderResults();
    renderIncidents();
    window.setInterval(refreshPublic, 30000);
    document.addEventListener('visibilitychange', refreshPublic);
}

async function initAgent() {
    const form = byId('centre-form');
    const submitButton = form.querySelector('button[type="submit"], button:not([type])');
    submitButton.disabled = true;

    const agent = await getCurrentAgent();
    if (!agent) return location.replace('connexion.html');
    byId('welcome').textContent = `Connecté : ${agent.prenom_agent} ${agent.nom_agent} (${agent.role_agent})`;
    byId('admin-link').hidden = agent.role_agent !== 'ADMIN';

    document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
        document.querySelectorAll('.tab-panel').forEach(panel => panel.hidden = panel.id !== button.dataset.tab);
    }));

    form.addEventListener('reset', () => {
        form.elements.id_centre.value = '';
        setError(form, '');
    });
    form.addEventListener('submit', saveCenter);
    submitButton.disabled = false;
    const incidentForm = byId('incident-form');
    incidentForm.addEventListener('reset', () => {
        incidentForm.elements.id_incident.value = '';
        incidentForm.elements.id_zone.value = '';
        setText(incidentForm.querySelector('h3'), 'Déclarer un incident');
        setError(incidentForm, '');
        clearDuplicateChoice();
    });
    incidentForm.addEventListener('input', event => {
        if (event.target !== byId('duplicate-choice') && !byId('duplicate-panel').hidden) {
            clearDuplicateChoice();
            setError(incidentForm, '');
        }
    });
    incidentForm.addEventListener('submit', saveIncident);
    initMessageManager();

    await Promise.all([
        loadCenters().catch(error => setText(byId('managed-centres'), error.message)),
        loadIncidents().catch(error => setText(byId('managed-incidents'), error.message))
    ]);
}

async function loadCenters() {
    const centers = await api('centres.php');
    const list = byId('managed-centres');
    list.replaceChildren();
    centers.forEach(center => {
        const card = template('managed-centre-template');
        setText(card.querySelector('[data-name]'), center.nom_centre);
        setText(card.querySelector('[data-state]'), center.etat_centre);
        setText(card.querySelector('[data-capacity]'), `${center.places_disponibles} / ${center.capacite_max} places`);
        card.querySelector('[data-edit]').addEventListener('click', () => {
            const form = byId('centre-form');
            form.reset();
            fillForm(form, center);
            form.elements.nom_centre.focus();
        });
        list.append(card);
    });
}

function fillForm(form, record) {
    Object.entries(record).forEach(([key, value]) => {
        if (!form.elements[key]) return;
        if (key === 'date_debut_incident') {
            form.elements[key].value = String(value).replace(' ', 'T');
            return;
        }
        if (form.elements[key].type === 'checkbox') form.elements[key].checked = Boolean(Number(value));
        else form.elements[key].value = value ?? '';
    });
}

async function saveCenter(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = form.querySelector('button[type="submit"], button:not([type])');
    const statusMessage = form.querySelector('[data-error]');
    if (submitButton.disabled) return;

    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type="checkbox"]').forEach(input => data[input.name] = input.checked);
    submitButton.disabled = true;
    statusMessage.classList.remove('error');
    setText(statusMessage, 'Enregistrement en cours…');

    try {
        await api('centres.php', {
            method: data.id_centre ? 'PUT' : 'POST',
            body: JSON.stringify(data)
        });
        form.reset();
        setText(statusMessage, data.id_centre ? 'Centre modifié.' : 'Centre ajouté.');
        await loadCenters().catch(() => {
            setText(statusMessage, 'Centre enregistré. Actualise la page pour recharger la liste.');
        });
    } catch (error) {
        statusMessage.classList.add('error');
        setError(form, error.message);
    } finally {
        submitButton.disabled = false;
    }
}

function clearDuplicateChoice() {
    const choice = byId('duplicate-choice');
    choice.replaceChildren();
    choice.disabled = true;
    byId('duplicate-panel').hidden = true;
}

function showDuplicateChoice(duplicates) {
    const choice = byId('duplicate-choice');
    choice.replaceChildren(new Option('Choisir une réponse', ''));
    for (const match of duplicates) {
        const label = [match.reference_incident, match.libelle_zone, formatDate(match.date_debut_incident)]
            .filter(Boolean).join(' · ');
        choice.add(new Option(`Rattacher à ${label}`, match.id_incident));
    }
    choice.add(new Option('Déclarer un incident distinct', 'distinct'));
    choice.disabled = false;
    byId('duplicate-panel').hidden = false;
    choice.focus();
}

async function loadIncidents() {
    const { incidents, zones } = await api('incidents.php?gestion=1');
    const list = byId('managed-incidents');
    const form = byId('incident-form');
    list.replaceChildren();
    if (!incidents.length) return setText(list, 'Aucun incident déclaré.');
    for (const incident of incidents) {
        const card = template('managed-incident-template');
        const original = incidents.find(item => Number(item.id_incident) === Number(incident.id_incident_original));
        const zone = zones.find(item => Number(item.id_incident) === Number(incident.id_incident));
        const summary = [incidentSummary(incident), formatDate(incident.date_debut_incident), zone?.libelle_zone];
        if (original) summary.push(`Doublon de ${original.reference_incident}`);
        setText(card.querySelector('[data-ref]'), incident.reference_incident);
        setText(card.querySelector('[data-info]'), summary.filter(Boolean).join(' · '));
        card.querySelector('[data-edit]').addEventListener('click', () => {
            if (form.querySelector('[type="submit"]').disabled) return;
            form.reset();
            fillForm(form, incident);
            if (zone) fillForm(form, zone);
            setText(form.querySelector('h3'), `Modifier ${incident.reference_incident}`);
            form.elements.reference_incident.focus();
        });
        list.append(card);
    }
}

async function saveIncident(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const reset = form.querySelector('[type="reset"]');
    const status = form.querySelector('[data-error]');
    if (submit.disabled) return;

    const data = Object.fromEntries(new FormData(form));
    data.zone = {};
    for (const key of ['id_zone', 'libelle_zone', 'latitude_zone', 'longitude_zone', 'rayon_metres']) {
        data.zone[key] = data[key];
        delete data[key];
    }
    const choice = byId('duplicate-choice');
    if (!choice.disabled && choice.value === 'distinct') data.confirmer_distinct = true;
    else if (!choice.disabled && choice.value) data.id_incident_original = Number(choice.value);

    submit.disabled = reset.disabled = true;
    status.classList.remove('error');
    setText(status, 'Enregistrement en cours…');
    try {
        await api('incidents.php', {
            method: data.id_incident ? 'PUT' : 'POST',
            body: JSON.stringify(data)
        });
        form.reset();
        const message = data.id_incident ? 'Incident modifié.' : 'Incident créé.';
        setText(status, data.id_incident_original ? 'Signalement rattaché à l’incident existant.' : message);
        await loadIncidents().catch(() => {
            setText(status, 'Enregistrement effectué. Recharge la page pour actualiser la liste.');
        });
    } catch (error) {
        status.classList.add('error');
        setText(status, error.message);
        if (error.duplicates?.length) showDuplicateChoice(error.duplicates);
        else clearDuplicateChoice();
    } finally {
        submit.disabled = reset.disabled = false;
    }
}

function setMessageOptions(select, placeholder, options) {
    const value = select.value;
    select.replaceChildren(new Option(placeholder, ''));
    for (const [id, label] of options) select.add(new Option(label, id));
    if (value && !options.has(value)) select.add(new Option('Cible indisponible · à remplacer', value));
    select.value = value;
}

function initMessageManager() {
    const form = byId('message-form');
    const fields = form.elements;
    const submit = form.querySelector('button[type="submit"]');
    const list = byId('managed-messages');
    const status = byId('managed-message-status');
    const success = byId('message-success');
    let loading = false;
    let saving = false;
    let targets = [];

    function edit(message) {
        if (saving || loading) return;
        form.reset();
        fillForm(form, message);
        setText(form.querySelector('h3'), 'Modifier le message');
        setText(submit, 'Enregistrer les modifications');
        fields.type_message.focus();
    }

    async function loadMessages() {
        if (loading) return;
        loading = true;
        submit.disabled = true;
        setText(status, '');
        try {
            const data = await api('messages.php?gestion=1');
            targets = data.cibles;
            const communes = new Map(data.communes.map(c => [String(c.code_insee), c.nom_commune + ' (' + c.code_postal + ')']));
            const zones = new Map();
            const incidents = new Map();
            for (const target of targets) {
                incidents.set(String(target.id_incident), target.reference_incident);
                if (target.id_zone) {
                    const name = target.libelle_zone || 'Zone n° ' + target.id_zone;
                    zones.set(String(target.id_zone), name + ' · ' + target.reference_incident);
                }
            }
            setMessageOptions(fields.code_insee, 'Aucune commune', communes);
            setMessageOptions(fields.id_zone, 'Aucune zone', zones);
            setMessageOptions(fields.id_incident, 'Aucun incident', incidents);

            list.replaceChildren();
            for (const message of data.messages) {
                const card = messageCard(message, true);
                const button = card.querySelector('[data-edit]');
                button.hidden = !message.visible;
                card.querySelector('[data-archived]').hidden = message.visible;
                button.addEventListener('click', () => edit(message));
                list.append(card);
            }
            if (!data.messages.length) setText(list, 'Aucun message publié.');
            submit.disabled = false;
        } catch (error) {
            list.replaceChildren();
            setText(status, error.message + ' Rouvre l’onglet Messages pour réessayer.');
        } finally {
            loading = false;
        }
    }

    form.addEventListener('reset', () => {
        fields.id_message.value = '';
        setText(form.querySelector('h3'), 'Publier un message');
        setText(submit, 'Publier');
        setText(success, '');
        setError(form, '');
    });
    form.addEventListener('input', () => setText(success, ''));
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (saving || submit.disabled) return;
        const values = Object.fromEntries(new FormData(form));
        setError(form, '');
        setText(success, '');
        if (!values.code_insee && !values.id_zone && !values.id_incident) {
            return setError(form, 'Choisis au moins une commune, une zone ou un incident.');
        }
        if (values.id_zone && values.id_incident && !targets.some(target =>
            String(target.id_zone) === values.id_zone && String(target.id_incident) === values.id_incident
        )) {
            return setError(form, 'La zone ne fait pas partie de cet incident.');
        }
        saving = true;
        submit.disabled = true;
        form.inert = true;
        try {
            await api('messages.php', { method: values.id_message ? 'PUT' : 'POST', body: JSON.stringify(values) });
            form.reset();
            setText(success, values.id_message ? 'Message modifié.' : 'Message publié.');
            await loadMessages();
        } catch (error) {
            setError(form, error.message);
            submit.disabled = false;
        } finally {
            form.inert = false;
            saving = false;
        }
    });
    document.querySelector('[data-tab="messages-section"]').addEventListener('click', () => {
        if (!saving) loadMessages();
    });
}

async function initAdmin() {
    const agent = await getCurrentAgent();
    if (!agent) return location.replace('connexion.html');
    if (agent.role_agent !== 'ADMIN') return location.replace('espace-agent.html');
    byId('agent-form').addEventListener('submit', saveAgent);
    byId('settings-form').addEventListener('submit', saveSetting);
    await loadAdminData();
}

async function loadAdminData() {
    const data = await api('admin.php');
    const agents = byId('agents');
    agents.replaceChildren();
    data.agents.forEach(agent => {
        const card = template('agent-template');
        setText(card.querySelector('[data-name]'), `${agent.prenom_agent} ${agent.nom_agent}`);
        setText(card.querySelector('[data-email]'), agent.email_agent);
        card.querySelector('[data-role]').value = agent.role_agent;
        card.querySelector('[data-active]').checked = Boolean(Number(agent.compte_actif));
        card.querySelector('[data-save]').addEventListener('click', async () => {
            await api('admin.php', { method: 'POST', body: JSON.stringify({ action: 'agent', id_agent: agent.id_agent, role_agent: card.querySelector('[data-role]').value, compte_actif: card.querySelector('[data-active]').checked }) });
            await loadAdminData();
        });
        agents.append(card);
    });
    const settings = byId('settings');
    settings.replaceChildren();
    data.parametres.forEach(setting => {
        const card = template('setting-template');
        setText(card.querySelector('[data-key]'), setting.cle_parametre);
        setText(card.querySelector('[data-value]'), setting.valeur_parametre);
        setText(card.querySelector('[data-description]'), setting.description_parametre);
        settings.append(card);
    });
}

async function saveAgent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.action = 'agent';
    try {
        await api('admin.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadAdminData();
    } catch (error) {
        setError(form, error.message);
    }
}

async function saveSetting(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.action = 'parametre';
    try {
        await api('admin.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadAdminData();
    } catch (error) {
        setError(form, error.message);
    }
}

const page = document.body.dataset.page;
const initializers = { public: initPublic, login: initLogin, agent: initAgent, admin: initAdmin };
if (initializers[page]) initializers[page]().catch(error => {
    const statusMessage = document.createElement('p');
    statusMessage.className = 'error';
    statusMessage.textContent = error.message;
    document.querySelector('main')?.prepend(statusMessage);
});
