const byId = id => document.getElementById(id);
const template = id => byId(id).content.firstElementChild.cloneNode(true);
const jsonHeaders = { 'Content-Type': 'application/json' };

async function api(path, options = {}) {
    const response = await fetch(`api/${path}`, {
        credentials: 'same-origin',
        ...options,
        headers: { ...jsonHeaders, ...(options.headers || {}) }
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.erreur || 'La requête a échoué.');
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

function distance(origin, destination) {
    const radians = Math.PI / 180;
    const dLat = (destination[0] - origin[0]) * radians;
    const dLon = (destination[1] - origin[1]) * radians;
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(origin[0] * radians) * Math.cos(destination[0] * radians) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function session() {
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
        codeInsee: data.features[0].properties.citycode || null
    };
}

async function initPublic() {
    const [centres, incidentData, messages] = await Promise.all([
        api('centres.php'),
        api('incidents.php'),
        api('messages.php')
    ]);
    const map = window.L ? L.map('map').setView([49.894, 2.295], 7) : null;
    const layers = map ? L.layerGroup().addTo(map) : null;

    if (map) {
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(map);
    } else {
        byId('map').textContent = 'Carte indisponible.';
    }

    function render(origin = null, sector = null) {
        const results = byId('centres');
        let available = centres.filter(centre => centre.etat_centre === 'OUVERT' && Number(centre.places_disponibles) > 0);
        if (origin) {
            available = available.filter(centre => distance(origin, [centre.latitude_centre, centre.longitude_centre]) <= 50000);
            available.sort((a, b) => distance(origin, [a.latitude_centre, a.longitude_centre]) - distance(origin, [b.latitude_centre, b.longitude_centre]));
        }
        results.replaceChildren();
        available.forEach(centre => {
            const card = template('centre-card-template');
            setText(card.querySelector('[data-name]'), centre.nom_centre);
            setText(card.querySelector('[data-address]'), `${centre.adresse_centre}, ${centre.code_postal} ${centre.nom_commune}`);
            setText(card.querySelector('[data-status]'), centre.etat_centre);
            setText(card.querySelector('[data-places]'), `${centre.places_disponibles} places disponibles sur ${centre.capacite_max}`);
            setText(card.querySelector('[data-distance]'), origin ? ` · ${(distance(origin, [centre.latitude_centre, centre.longitude_centre]) / 1000).toFixed(1)} km` : '');
            const services = [centre.acces_pmr && 'PMR', centre.accueil_animaux && 'Animaux', centre.sanitaires && 'Sanitaires', centre.restauration && 'Restauration'].filter(Boolean).join(' · ');
            setText(card.querySelector('[data-services]'), services);
            setText(card.querySelector('[data-updated]'), `Dernière mise à jour : ${formatDate(centre.date_maj_centre)}`);
            card.querySelector('[data-stale]').hidden = !centre.information_ancienne;
            card.querySelector('[data-details]').addEventListener('click', () => showCentre(centre));
            results.append(card);
        });
        if (!available.length) results.textContent = 'Aucun centre ouvert avec des places disponibles.';

        if (layers) {
            layers.clearLayers();
            centres.forEach(centre => {
                const color = { OUVERT: '#16865c', COMPLET: '#d97706', FERME: '#64748b' }[centre.etat_centre];
                L.circleMarker([centre.latitude_centre, centre.longitude_centre], { radius: 8, color: '#ffffff', weight: 2, fillOpacity: 1, fillColor: color })
                    .addTo(layers).bindTooltip(`${centre.nom_centre} — ${centre.etat_centre}`).on('click', () => showCentre(centre));
            });
            incidentData.zones.forEach(zone => {
                L.circle([zone.latitude_zone, zone.longitude_zone], { radius: Number(zone.rayon_metres), color: '#dc2626', fillOpacity: 0.18 })
                    .addTo(layers).bindTooltip(zone.libelle_zone || 'Zone d’incident — EXERCICE SAE');
            });
            if (origin) L.circleMarker(origin, { radius: 6, color: '#174d93' }).addTo(layers).bindTooltip('Position de recherche');
        }
        renderMessages(origin, sector);
        renderIncidents();
    }

    function showCentre(centre) {
        const details = byId('centre-details');
        details.replaceChildren();
        const title = document.createElement('h2');
        title.textContent = centre.nom_centre;
        details.append(title);
        [
            ['Adresse', `${centre.adresse_centre}, ${centre.code_postal} ${centre.nom_commune}`],
            ['État', centre.etat_centre],
            ['Places disponibles', `${centre.places_disponibles} / ${centre.capacite_max}`],
            ['Accès PMR', Number(centre.acces_pmr) ? 'Oui' : 'Non'],
            ['Accueil des animaux', Number(centre.accueil_animaux) ? 'Oui' : 'Non'],
            ['Sanitaires', Number(centre.sanitaires) ? 'Oui' : 'Non'],
            ['Restauration', Number(centre.restauration) ? 'Oui' : 'Non'],
            ['Mise à jour', formatDate(centre.date_maj_centre)]
        ].forEach(([label, value]) => {
            const paragraph = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = `${label} : `;
            paragraph.append(strong, document.createTextNode(value));
            details.append(paragraph);
        });
        byId('centre-dialog').showModal();
    }

    function renderMessages(origin, sector) {
        const list = byId('messages');
        list.replaceChildren();
        const relevant = messages.filter(message => {
            if (!sector) return true;
            if (message.code_insee && sector && message.code_insee === sector) return true;
            const targetZones = incidentData.zones.filter(zone =>
                Number(zone.id_zone) === Number(message.id_zone)
                || Number(zone.id_incident) === Number(message.id_incident)
            );
            return Boolean(origin && targetZones.some(zone => distance(origin, [zone.latitude_zone, zone.longitude_zone]) <= Number(zone.rayon_metres)));
        });
        relevant.forEach(message => {
            const card = template('message-template');
            setText(card.querySelector('[data-type]'), message.type_message);
            setText(card.querySelector('[data-content]'), message.contenu_message);
            setText(card.querySelector('[data-origin]'), `${message.origine_message} · ${formatDate(message.date_publication)}`);
            list.append(card);
        });
        if (!relevant.length) list.textContent = 'Aucun message publié pour ce secteur.';
    }

    function renderIncidents() {
        const list = byId('incidents');
        list.replaceChildren();
        incidentData.incidents.filter(item => item.etat_incident !== 'TERMINE' && !item.id_incident_original).forEach(incident => {
            const card = template('incident-template');
            setText(card.querySelector('[data-reference]'), incident.reference_incident);
            setText(card.querySelector('[data-severity]'), `${incident.niveau_incident} · ${incident.etat_incident}`);
            setText(card.querySelector('[data-description]'), incident.description_incident);
            list.append(card);
        });
        if (!list.childElementCount) list.textContent = 'Aucun incident en cours.';
    }

    byId('search-form').addEventListener('submit', async event => {
        event.preventDefault();
        const query = new FormData(event.currentTarget).get('query').trim();
        if (!query) return render();
        try {
            const result = await geocode(query);
            map?.setView(result.position, 12);
            render(result.position, result.codeInsee);
            byId('search-status').textContent = 'Centres disponibles à proximité, triés par distance approximative.';
        } catch (error) {
            byId('search-status').textContent = error.message;
        }
    });

    byId('use-position').addEventListener('click', () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(position => {
            const origin = [position.coords.latitude, position.coords.longitude];
            map?.setView(origin, 12);
            render(origin);
            byId('search-status').textContent = 'Position utilisée pour cette recherche.';
        }, () => {
            byId('search-status').textContent = 'Position indisponible ou autorisation refusée.';
        });
    });

    document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => byId('centre-dialog').close()));
    render();
    renderMessages();
    renderIncidents();
}

async function initAgent() {
    const agent = await session();
    if (!agent) return location.replace('connexion.html');
    byId('welcome').textContent = `Connecté : ${agent.prenom_agent} ${agent.nom_agent} (${agent.role_agent})`;
    byId('admin-link').hidden = agent.role_agent !== 'ADMIN';

    document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
        document.querySelectorAll('.tab-panel').forEach(panel => panel.hidden = panel.id !== button.dataset.tab);
    }));

    await Promise.all([loadCentres(), loadIncidents(), loadMessages()]);
    byId('centre-form').addEventListener('submit', saveCentre);
    byId('incident-form').addEventListener('submit', saveIncident);
    byId('message-form').addEventListener('submit', saveMessage);
}

let centresCache = [];
async function loadCentres() {
    centresCache = await api('centres.php');
    const list = byId('managed-centres');
    list.replaceChildren();
    centresCache.forEach(centre => {
        const card = template('managed-centre-template');
        setText(card.querySelector('[data-name]'), centre.nom_centre);
        setText(card.querySelector('[data-state]'), centre.etat_centre);
        setText(card.querySelector('[data-capacity]'), `${centre.places_disponibles} / ${centre.capacite_max} places`);
        card.querySelector('[data-edit]').addEventListener('click', () => fillForm(byId('centre-form'), centre));
        list.append(card);
    });
}

function fillForm(form, record) {
    Object.entries(record).forEach(([key, value]) => {
        if (!form.elements[key]) return;
        if (key === 'date_debut_incident') {
            const date = new Date(String(value).replace(' ', 'T'));
            date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
            form.elements[key].value = date.toISOString().slice(0, 16);
            return;
        }
        if (form.elements[key].type === 'checkbox') form.elements[key].checked = Boolean(Number(value));
        else form.elements[key].value = value ?? '';
    });
}

async function saveCentre(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(form, '');
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type="checkbox"]').forEach(input => data[input.name] = input.checked);
    try {
        await api('centres.php', { method: data.id_centre ? 'PUT' : 'POST', body: JSON.stringify(data) });
        form.reset();
        await loadCentres();
    } catch (error) {
        setError(form, error.message);
    }
}

let incidentsCache = { incidents: [], zones: [] };
async function loadIncidents() {
    incidentsCache = await api('incidents.php');
    const list = byId('managed-incidents');
    list.replaceChildren();
    incidentsCache.incidents.forEach(incident => {
        const card = template('managed-incident-template');
        setText(card.querySelector('[data-ref]'), incident.reference_incident);
        const original = incidentsCache.incidents.find(item => Number(item.id_incident) === Number(incident.id_incident_original));
        const duplicateInfo = original ? ` · Doublon de ${original.reference_incident}` : '';
        setText(card.querySelector('[data-info]'), `${incident.type_incident} · ${incident.etat_incident}${duplicateInfo}`);
        card.querySelector('[data-edit]').addEventListener('click', () => {
            fillForm(byId('incident-form'), incident);
            const zone = incidentsCache.zones.find(item => Number(item.id_incident) === Number(incident.id_incident));
            if (zone) fillForm(byId('incident-form'), zone);
        });
        list.append(card);
    });
}

async function saveIncident(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(form, '');
    const values = Object.fromEntries(new FormData(form));
    const date = values.date_debut_incident.replace('T', ' ') + ':00';
    const zone = {
        id_zone: values.id_zone,
        libelle_zone: values.libelle_zone,
        latitude_zone: values.latitude_zone,
        longitude_zone: values.longitude_zone,
        rayon_metres: values.rayon_metres
    };
    delete values.id_zone;
    delete values.libelle_zone;
    delete values.latitude_zone;
    delete values.longitude_zone;
    delete values.rayon_metres;
    values.date_debut_incident = date;
    values.zone = zone;
    try {
        await api('incidents.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadIncidents();
    } catch (error) {
        setError(form, error.message);
    }
}

let messagesCache = [];
async function loadMessages() {
    messagesCache = await api('messages.php');
    const list = byId('managed-messages');
    list.replaceChildren();
    messagesCache.forEach(message => {
        const card = template('managed-message-template');
        setText(card.querySelector('[data-type]'), message.type_message);
        setText(card.querySelector('[data-content]'), message.contenu_message);
        card.querySelector('[data-edit]').addEventListener('click', () => fillForm(byId('message-form'), message));
        list.append(card);
    });
}

async function saveMessage(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(form, '');
    const values = Object.fromEntries(new FormData(form));
    try {
        await api('messages.php', { method: 'POST', body: JSON.stringify(values) });
        form.reset();
        await loadMessages();
    } catch (error) {
        setError(form, error.message);
    }
}

async function initAdmin() {
    const agent = await session();
    if (!agent) return location.replace('connexion.html');
    if (agent.role_agent !== 'ADMIN') return location.replace('espace-agent.html');
    await loadAdminData();
    byId('agent-form').addEventListener('submit', saveAgent);
    byId('settings-form').addEventListener('submit', saveSetting);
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
    const status = document.createElement('p');
    status.className = 'error';
    status.textContent = error.message;
    document.querySelector('main')?.prepend(status);
});
