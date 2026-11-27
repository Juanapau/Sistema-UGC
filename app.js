// ========================================
// SISTEMA DE GESTIÓN DE CONVIVENCIA CENSA
// ========================================

// ============================================================
// CONFIGURACIÓN — URL ÚNICA DEL SISTEMA UNIFICADO
// 👉 Reemplaza URL_UNICA con la URL de tu nuevo Apps Script
// ============================================================
const URL_BASE = 'https://script.google.com/macros/s/AKfycbxzxH-mSiQnYZAADC7JLwnfbYvKYwNyOje1Tje77PP8u9Gv_ksx_CEk0J8R1e1fHiTM/exec';

// Genera automáticamente las URLs por hoja usando el parámetro ?hoja=
let CONFIG = {
    urlIncidencias:   URL_BASE + '?hoja=Incidencias',
    urlTardanzas:     URL_BASE + '?hoja=Tardanzas',
    urlContactos:     URL_BASE + '?hoja=Contactos',
    urlEstudiantes:   URL_BASE + '?hoja=Estudiantes',
    urlReuniones:     URL_BASE + '?hoja=Reuniones',
    urlNotasRapidas:  URL_BASE + '?hoja=Notas',
    urlMaestros:      URL_BASE + '?hoja=Docentes',
    urlHorarios:      URL_BASE + '?hoja=Horarios',
    urlNotificaciones: URL_BASE + '?hoja=Notificaciones',
    urlCondicionales: URL_BASE + '?hoja=Condicionales',
    urlCitaciones:    URL_BASE + '?hoja=Citaciones',
    urlConfig:        URL_BASE + '?hoja=Config'
};

// Guardar URLs predeterminadas (las del código)
const CONFIG_PREDETERMINADO = { ...CONFIG };
// Nota: para cambiar la URL base edita URL_BASE arriba

// ============================================================
// HISTORIAL POR AÑO ESCOLAR
// El año activo se lee de la hoja "Config" al iniciar. Mientras no se
// haya cargado, queda vacío y el sistema se comporta como antes.
// ============================================================
let ANIO_ACTIVO = '';
let ANIOS_DISPONIBLES = [];
// Hojas cuyos datos se filtran y se sellan por año escolar
const HOJAS_CON_ANIO = ['Incidencias', 'Tardanzas', 'Estudiantes'];

// Lee la hoja Config y guarda el año activo y la lista de años disponibles
async function cargarConfig() {
    try {
        const resp = await fetch(CONFIG.urlConfig);
        if (!resp.ok) { console.warn('⚠️ No se pudo leer Config:', resp.status); return; }
        const filas = await resp.json();
        if (Array.isArray(filas) && filas.length > 0) {
            const cfg = filas[0];
            ANIO_ACTIVO = String(cfg['añoActivo'] || cfg['anoActivo'] || '').trim();
            const disp = String(cfg['añosDisponibles'] || cfg['anosDisponibles'] || ANIO_ACTIVO || '');
            ANIOS_DISPONIBLES = disp.split(',').map(s => s.trim()).filter(Boolean);
            console.log('📅 Año activo:', ANIO_ACTIVO, '| Años disponibles:', ANIOS_DISPONIBLES);
        }
    } catch (err) {
        console.error('❌ Error leyendo Config:', err);
    }
}

// Año que se está visualizando en el panel (por defecto = año activo)
let ANIO_VISTA = '';

// Módulo -> página de consulta (solo lectura) usada para años pasados
const PAGINAS_CONSULTA = {
    'incidencias': 'incidencias-consulta.html',
    'tardanzas':   'tardanzas-consulta.html',
    'reuniones':   'reuniones-consulta.html',
    'estudiantes': 'estudiantes-consulta.html',
    'reportes':    'estadisticas-consulta.html'
};

// Llena el selector de años y aplica el modo según el año elegido
function inicializarSelectorAnio() {
    const sel = document.getElementById('selectorAnio');
    if (!sel) return;

    // Si se vuelve al panel desde una consulta con ?anio=, reabrir en modo
    // consulta de ese año (siempre que el año exista y no sea el activo).
    const anioURL = new URLSearchParams(location.search).get('anio') || '';
    const anios = (ANIOS_DISPONIBLES && ANIOS_DISPONIBLES.length) ? ANIOS_DISPONIBLES.slice() : [ANIO_ACTIVO];
    const anioConsulta = (anioURL && anioURL !== ANIO_ACTIVO && anios.includes(anioURL)) ? anioURL : '';

    ANIO_VISTA = anioConsulta || ANIO_ACTIVO;
    anios.sort().reverse(); // más reciente arriba
    sel.innerHTML = anios.map(function(a) {
        const actual = (a === ANIO_ACTIVO);
        const seleccionado = (a === ANIO_VISTA);
        return '<option value="' + a + '"' + (seleccionado ? ' selected' : '') + '>' + a + (actual ? ' (actual)' : '') + '</option>';
    }).join('');
    aplicarModoVista(ANIO_VISTA);
}

// Cambia el año visualizado (lo llama el <select>)
function cambiarAnioVista(anio) {
    ANIO_VISTA = anio;
    aplicarModoVista(anio);
}

// Modo normal (año activo) vs modo consulta (año pasado, solo lectura)
function aplicarModoVista(anio) {
    // Quitar el ocultamiento preventivo: a partir de aquí mandan los estilos inline.
    document.documentElement.classList.remove('pre-modo-consulta');
    const esConsulta = (anio && anio !== ANIO_ACTIVO);
    const cardMaestros  = document.getElementById('cardMaestros');
    const cardContactos = document.getElementById('cardContactos');
    const banner        = document.getElementById('bannerConsulta');
    const bannerAnio    = document.getElementById('bannerConsultaAnio');
    const fabMenu       = document.getElementById('fabMenu');
    const btnCampana    = document.querySelector('.notificaciones-btn');

    if (cardMaestros)  cardMaestros.style.display  = esConsulta ? 'none' : '';
    if (cardContactos) cardContactos.style.display = esConsulta ? 'none' : '';
    if (fabMenu)       fabMenu.classList.toggle('modo-consulta', esConsulta);
    if (btnCampana)    btnCampana.style.display    = esConsulta ? 'none' : '';
    if (banner)        banner.style.display        = esConsulta ? 'block' : 'none';
    if (esConsulta && bannerAnio) bannerAnio.textContent = anio;
}

// ============================================================
// FASE 5 — INICIAR NUEVO AÑO ESCOLAR (cierre/inicio de año)
// ============================================================

// "2025-2026" -> "2026-2027". Si no se puede parsear, usa el año calendario.
function calcularAnioSiguiente(anioStr) {
    const m = String(anioStr || '').match(/(\d{4})\s*-\s*(\d{4})/);
    if (m) { const a = parseInt(m[1], 10); return (a + 1) + '-' + (a + 2); }
    const y = new Date().getFullYear();
    return y + '-' + (y + 1);
}

// Año escolar esperado según la fecha (1 ago–30 jun). Julio cuenta como año anterior,
// así el aviso solo aparece a partir del 1 de agosto.
function calcularAnioEscolarEsperado(hoy) {
    hoy = hoy || new Date();
    const y = hoy.getFullYear();
    const mes = hoy.getMonth() + 1; // 1–12
    return (mes >= 8) ? (y + '-' + (y + 1)) : ((y - 1) + '-' + y);
}

// Detección automática + aviso al iniciar (solo admin, solo en vista del año activo).
function verificarInicioAnioEscolar() {
    if (typeof window.esAdministradorUGC === 'function' && !window.esAdministradorUGC()) return;
    if (new URLSearchParams(location.search).get('anio')) return; // en modo consulta no se avisa
    if (!ANIO_ACTIVO) return;

    const esperado = calcularAnioEscolarEsperado();
    if (esperado === ANIO_ACTIVO) return; // todo al día

    // No repetir el aviso en la misma sesión si ya se mostró/pospuso
    if (sessionStorage.getItem('avisoInicioAnio') === esperado) return;
    sessionStorage.setItem('avisoInicioAnio', esperado);

    const nuevoAnio = calcularAnioSiguiente(ANIO_ACTIVO);
    mostrarModalConfirmacion(
        '📅 ¿Iniciar nuevo año escolar?',
        'Parece que comenzó el año escolar <strong>' + esperado + '</strong>, pero el año activo del sistema sigue siendo <strong>' + ANIO_ACTIVO + '</strong>.<br><br>' +
        '¿Deseas iniciar el año <strong>' + nuevoAnio + '</strong> ahora?<br><br>' +
        'No se borra ningún dato: el año <strong>' + ANIO_ACTIVO + '</strong> quedará disponible para consulta.',
        true,
        function() { ejecutarInicioNuevoAnio(nuevoAnio); },
        'Sí, iniciar ' + nuevoAnio
    );
}

// Botón manual del panel de Configuración (a demanda, solo admin).
function iniciarNuevoAnio() {
    if (typeof window.esAdministradorUGC === 'function' && !window.esAdministradorUGC()) {
        mostrarModalConfirmacion('⚠️ Acción no permitida',
            'Solo el usuario administrador puede iniciar un nuevo año escolar.',
            false, null, 'Entendido');
        return;
    }
    if (!ANIO_ACTIVO) {
        mostrarModalConfirmacion('⚠️ Año activo no disponible',
            'Aún no se cargó el año activo desde la hoja Config. Espera unos segundos e inténtalo de nuevo.',
            false, null, 'Entendido');
        return;
    }
    const nuevoAnio = calcularAnioSiguiente(ANIO_ACTIVO);
    mostrarModalConfirmacion(
        '📅 Iniciar nuevo año escolar',
        'Esto cambiará el año activo de <strong>' + ANIO_ACTIVO + '</strong> a <strong>' + nuevoAnio + '</strong>.<br><br>' +
        'No se borra ningún dato: el año <strong>' + ANIO_ACTIVO + '</strong> quedará disponible para consulta en el selector. ' +
        'Después podrás importar el listado de estudiantes del nuevo año.<br><br>¿Deseas continuar?',
        true,
        function() { ejecutarInicioNuevoAnio(nuevoAnio); },
        'Sí, iniciar ' + nuevoAnio
    );
}

// Ejecuta el cambio de año: actualiza Config (sin borrar datos) y refresca la vista.
async function ejecutarInicioNuevoAnio(nuevoAnio) {
    // 1. Construir la nueva lista de años disponibles (sin duplicados)
    let lista = (ANIOS_DISPONIBLES && ANIOS_DISPONIBLES.length) ? ANIOS_DISPONIBLES.slice() : [];
    if (ANIO_ACTIVO && !lista.includes(ANIO_ACTIVO)) lista.push(ANIO_ACTIVO);
    if (!lista.includes(nuevoAnio)) lista.push(nuevoAnio);
    const listaStr = lista.join(',');

    // 2. Persistir en la hoja Config (fila 2 = índice 0) reutilizando la ruta de actualización
    try {
        await enviarGoogleSheets(CONFIG.urlConfig, { 'añoActivo': nuevoAnio, 'añosDisponibles': listaStr }, 'actualizar', 0);
    } catch (e) {
        console.error('❌ Error actualizando Config:', e);
    }

    // 3. Actualizar estado local (autoridad de la sesión; no se vuelve a leer Config)
    ANIO_ACTIVO = nuevoAnio;
    ANIOS_DISPONIBLES = lista;
    ANIO_VISTA = nuevoAnio;

    // 4. Vaciar en memoria solo las hojas selladas por año (NO se borra nada en el Sheet)
    datosIncidencias = [];
    datosTardanzas = [];
    datosReuniones = [];
    datosEstudiantes = [];

    // 5. Refrescar el selector mostrando el nuevo año como actual (sin honrar ?anio=)
    const sel = document.getElementById('selectorAnio');
    if (sel) {
        const anios = lista.slice().sort().reverse();
        sel.innerHTML = anios.map(function(a) {
            const actual = (a === ANIO_ACTIVO);
            return '<option value="' + a + '"' + (actual ? ' selected' : '') + '>' + a + (actual ? ' (actual)' : '') + '</option>';
        }).join('');
    }
    aplicarModoVista(ANIO_ACTIVO);

    // 6. Cerrar el panel de Configuración si está abierto y refrescar lo visible
    if (typeof closeModal === 'function') closeModal('modalConfiguracion');
    if (typeof actualizarAlertas === 'function') actualizarAlertas();
    if (typeof cargarTablaReuniones === 'function') cargarTablaReuniones();
    if (typeof actualizarEstadisticasReuniones === 'function') actualizarEstadisticasReuniones();

    // 7. Confirmación final
    mostrarModalConfirmacion('✅ Año escolar iniciado',
        'El año activo ahora es <strong>' + nuevoAnio + '</strong>. Ya puedes importar el listado de estudiantes del nuevo año. ' +
        'El año anterior queda disponible para consulta en el selector.',
        false, null, 'Entendido');
}

// Almacenamiento de datos local
let datosIncidencias = [];
let datosTardanzas = [];
let datosContactos = [];
let datosEstudiantes = [];
let datosReuniones = [];

// Cursos disponibles
const CURSOS = ['1roA','1roB','1roC','2doA','2doB','2doC','3roA','3roB','3roC',
                '4toA','4toB','4toC','5toA','5toB','5toC','6toA','6toB','6toC'];

// ==================
// FUNCIONES PARA CARGAR DATOS DESDE GOOGLE SHEETS
// ==================
async function cargarDatosDesdeGoogleSheets(url) {
    if (!url) {
        console.log('No hay URL configurada');
        return [];
    }

    // Si la hoja se filtra por año escolar y ya conocemos el año activo,
    // agregar &anio= para traer solo los registros del año actual.
    const mHoja = url.match(/[?&]hoja=([^&]+)/);
    const hojaUrl = mHoja ? decodeURIComponent(mHoja[1]) : '';
    if (ANIO_ACTIVO && HOJAS_CON_ANIO.includes(hojaUrl) && !/[?&]anio=/.test(url)) {
        url += '&anio=' + encodeURIComponent(ANIO_ACTIVO);
    }

    console.log('Cargando datos desde:', url);
    
    try {
        // Usar fetch simple - Apps Script acepta GET sin problemas
        const response = await fetch(url);
        
        if (response.ok) {
            const data = await response.json();
            console.log('Datos cargados desde Google Sheets:', data.length, 'registros');
            return data;
        } else {
            console.error('Error al cargar datos:', response.status, response.statusText);
            return [];
        }
    } catch (error) {
        console.error('Error al cargar datos:', error);
        return [];
    }
}

// Funciones de recarga manual
async function recargarIncidencias() {
    const tbody = document.getElementById('bodyIncidencias');
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#666;">🔄 Recargando...</td></tr>';
    
    if (CONFIG.urlIncidencias) {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias);
        if (datos && datos.length > 0) {
            datosIncidencias = datos;
            cargarTablaIncidencias();
            mostrarAlerta('alertIncidencias', `✅ ${datos.length} incidencias recargadas`);
        } else {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#dc3545;">⚠️ No se pudieron cargar los datos</td></tr>';
        }
    }
}

async function recargarTardanzas() {
    const tbody = document.getElementById('bodyTardanzas');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#666;">🔄 Recargando...</td></tr>';
    
    if (CONFIG.urlTardanzas) {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas);
        if (datos && datos.length > 0) {
            datosTardanzas = datos;
            cargarTablaTardanzas();
            mostrarAlerta('alertTardanzas', `✅ ${datos.length} tardanzas recargadas`);
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#dc3545;">⚠️ No se pudieron cargar los datos</td></tr>';
        }
    }
}

async function recargarContactos() {
    const tbody = document.getElementById('bodyContactos');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#666;">🔄 Recargando...</td></tr>';
    
    if (CONFIG.urlContactos) {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlContactos);
        if (datos && datos.length > 0) {
            // Limpiar datos: eliminar campo Curso si existe
            datosContactos = datos.map(c => {
                const contactoLimpio = {...c};
                delete contactoLimpio['Curso'];
                delete contactoLimpio.curso;
                return contactoLimpio;
            });
            cargarTablaContactos();
            mostrarAlerta('alertContactos', `✅ ${datos.length} contactos recargados`);
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#dc3545;">⚠️ No se pudieron cargar los datos</td></tr>';
        }
    }
}

async function recargarEstudiantes() {
    const tbody = document.getElementById('bodyEstudiantes');
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:40px;color:#666;">🔄 Recargando...</td></tr>';
    
    if (CONFIG.urlEstudiantes) {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes);
        if (datos && datos.length > 0) {
            datosEstudiantes = datos;
            cargarTablaEstudiantes();
            actualizarDatalistsEstudiantes();
            mostrarAlerta('alertEstudiantes', `✅ ${datos.length} estudiantes recargados`);
        } else {
            tbody.innerHTML = '<tr><td colspan="2" style="text-align:center;padding:40px;color:#dc3545;">⚠️ No se pudieron cargar los datos</td></tr>';
        }
    }
}

// ==================
// INICIALIZACIÓN
// ==================
function inicializarSistema() {
    console.log('Inicializando sistema CENSA...');
    const configGuardada = localStorage.getItem('censaConfig');
    if (configGuardada) {
        const configUsuario = JSON.parse(configGuardada);
        
        // Fusionar: URLs del código (predeterminadas) + URLs modificadas por el usuario
        // Si el usuario cambió una URL, esa se mantiene. Si no, usa la del código.
        CONFIG = {
            ...CONFIG_PREDETERMINADO, // URLs del código (siempre actualizadas)
            ...configUsuario // Sobrescribir solo las que el usuario haya modificado
        };
        
        console.log('✅ Configuración cargada y fusionada con URLs del código');
        console.log('📋 CONFIG actual:', CONFIG);
    } else {
        console.log('No hay configuración guardada, usando URLs del código');
    }
    cargarDatosEjemplo();

    // Inicializar el sistema de notificaciones al cargar la página, para que el
    // contador (badge rojo) de la campanita se actualice en segundo plano sin
    // necesidad de abrir el panel. Arranca el sondeo periódico que refresca el badge.
    if (typeof inicializarSistemaNotificaciones === 'function' &&
        (CONFIG.urlNotificaciones || (typeof urlNotificaciones !== 'undefined' && urlNotificaciones))) {
        inicializarSistemaNotificaciones();
    }
}

// Ejecutar en múltiples eventos para compatibilidad con móviles
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarSistema);
} else {
    // DOM ya está listo
    inicializarSistema();
}

// Backup con window.onload
window.addEventListener('load', function() {
    console.log('Window load event');
    
    // Aplicar tema guardado
    const temaGuardado = localStorage.getItem('censaTema') || 'claro';
    aplicarTema(temaGuardado);
    
    // Aplicar vista compacta si está activada
    if (localStorage.getItem('censaVistaCompacta') === 'true') {
        document.body.classList.add('vista-compacta');
    }
    
    // Aplicar preferencia de animaciones
    if (localStorage.getItem('censaAnimaciones') === 'false') {
        document.body.classList.add('sin-animaciones');
    }
    
    if (!CONFIG.urlIncidencias && !CONFIG.urlTardanzas) {
        inicializarSistema();
    }
});

// ==================
// NAVEGACIÓN
// ==================
function openModule(moduleName) {
    // En modo consulta (año pasado) abrir la página de solo lectura del año seleccionado
    if (ANIO_VISTA && ANIO_VISTA !== ANIO_ACTIVO) {
        const pagina = PAGINAS_CONSULTA[moduleName];
        if (pagina) { window.location.href = pagina + '?anio=' + encodeURIComponent(ANIO_VISTA); return; }
        if (moduleName === 'maestros' || moduleName === 'contactos') return;
    }
    // Recargar configuración en cada apertura de módulo (importante para móviles)
    const configGuardada = localStorage.getItem('censaConfig');
    if (configGuardada) {
        // Fusionar con las URLs del código para no perder ninguna (p. ej. urlMaestros)
        // si la config guardada es vieja y no las incluye.
        CONFIG = { ...CONFIG_PREDETERMINADO, ...JSON.parse(configGuardada) };
        console.log('Config recargada para módulo:', moduleName, CONFIG);
    }
    
    const modals = {
        'incidencias': crearModalIncidencias,
        'tardanzas': crearModalTardanzas,
        'contactos': crearModalContactos,
        'estudiantes': crearModalEstudiantes,
        'reuniones': crearModalReuniones,
        'configuracion': crearModalConfiguracion,
        'reportes': crearModalReportes,
        'maestros': crearModalMaestros,
        'citaciones': verCitaciones
    };
    
    const modalContainer = document.getElementById('modalContainer');
    modalContainer.innerHTML = '';
    modals[moduleName]();
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.style.display = 'none';
}

// ============================================================
// BLOQUEO DEL SCROLL DEL FONDO CUANDO HAY UN MODAL ABIERTO (móvil)
// En celulares, al desplazar dentro de un modal el navegador a veces
// desplaza la pantalla principal que está detrás. Esto detecta cuándo
// hay un modal visible y bloquea el fondo mientras tanto.
// ============================================================
(function () {
    let pendiente = false;
    function hayModalVisible() {
        const modales = document.querySelectorAll('.modal, .modal-confirm');
        for (let i = 0; i < modales.length; i++) {
            const disp = window.getComputedStyle(modales[i]).display;
            if (disp && disp !== 'none') return true;
        }
        return false;
    }
    function revisar() {
        pendiente = false;
        const abierto = hayModalVisible();
        document.documentElement.classList.toggle('modal-abierto', abierto);
        if (document.body) document.body.classList.toggle('modal-abierto', abierto);
    }
    function programar() {
        if (!pendiente) {
            pendiente = true;
            (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(revisar);
        }
    }
    function iniciar() {
        try {
            const obs = new MutationObserver(programar);
            obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
        } catch (e) { /* MutationObserver no disponible */ }
        revisar();
    }
    if (document.body) iniciar();
    else document.addEventListener('DOMContentLoaded', iniciar);
})();

// Función eliminada - Los modales ahora solo se cierran con el botón X
// window.onclick = function(event) {
//     if (event.target.classList.contains('modal')) {
//         event.target.style.display = 'none';
//     }
// };


// ==================
// MODAL INCIDENCIAS
// ==================
function crearModalIncidencias() {
    const html = `
<div id="modalIncidencias" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>📋 Registro de Incidencias</h2>
            <span class="close" onclick="closeModal('modalIncidencias')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertIncidencias" style="display:none;"></div>
            
            <h3>Nueva Incidencia</h3>
            <form id="formIncidencia" onsubmit="registrarIncidencia(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label>Fecha y Hora *</label>
                        <input type="datetime-local" id="fechaIncidencia" required>
                    </div>
                    <div class="form-group" style="position:relative;">
                        <label>Estudiante *</label>
                        <input type="text" 
                               id="nombreEstudianteInc" 
                               required 
                               autocomplete="off"
                               oninput="filtrarEstudiantesIncidencia()"
                               onfocus="mostrarSugerenciasIncidencia()"
                               placeholder="Escribe el nombre del estudiante...">
                        <div id="sugerenciasIncidencia" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Curso *</label>
                        <select id="cursoIncidencia" required>
                            <option value="">Seleccione</option>
                            ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Tipo de Conducta *</label>
                        <select id="tipoConducta" required onchange="onCambioTipoConducta()">
                            <option value="">Seleccione el tipo</option>
                            <optgroup label="FALTAS LEVES">
                                <option value="Llegada tarde al aula">Llegada tarde al aula</option>
                                <option value="Salir sin permiso del aula">Salir sin permiso del aula</option>
                                <option value="Indisciplina en el aula">Indisciplina en el aula</option>
                                <option value="Uso de dispositivos tecnológicos sin autorización">Uso de dispositivos tecnológicos sin autorización</option>
                                <option value="Uso de lenguaje obsceno o soez">Uso de lenguaje obsceno o soez</option>
                                <option value="Faltas frecuentes por uniformidad">Faltas frecuentes por uniformidad</option>
                                <option value="Presentación personal (corte de pelo, uso correcto del uniforme)">Presentación personal (corte de pelo, uso correcto del uniforme)</option>
                                <option value="Presentación personal (uñas postizas, maquillaje, tintes o mechones)">Presentación personal (uñas postizas, maquillaje, tintes o mechones)</option>
                            </optgroup>
                            <optgroup label="FALTAS GRAVES">
                                <option value="Agresión verbal">Agresión verbal</option>
                                <option value="Bullying">Bullying</option>
                                <option value="Falta de respeto a compañero/a">Falta de respeto a compañero/a</option>
                                <option value="Falta de respeto a maestro/a">Falta de respeto a maestro/a</option>
                                <option value="Falta de respeto a personal administrativo o de apoyo">Falta de respeto a personal administrativo o de apoyo</option>
                                <option value="Desafío a la autoridad">Desafío a la autoridad</option>
                                <option value="Daño a mobiliario de la escuela">Daño a mobiliario de la escuela</option>
                                <option value="Daño a pertenencia de compañero/a">Daño a pertenencia de compañero/a</option>
                                <option value="Uso inadecuado de redes sociales">Uso inadecuado de redes sociales</option>
                                <option value="Fraude académico / copia en evaluaciones">Fraude académico / copia en evaluaciones</option>
                                <option value="Conducta inapropiada en actos cívicos o actividades institucionales">Conducta inapropiada en actos cívicos o actividades institucionales</option>
                            </optgroup>
                            <optgroup label="FALTAS MUY GRAVES">
                                <option value="Agresión física">Agresión física</option>
                                <option value="Cyberbullying">Cyberbullying</option>
                                <option value="Salida del centro sin autorización">Salida del centro sin autorización</option>
                                <option value="Consumo o portación de sustancias prohibidas">Consumo o portación de sustancias prohibidas</option>
                                <option value="Portación de objetos peligrosos o prohibidos">Portación de objetos peligrosos o prohibidos</option>
                                <option value="Falsificación de firma o documentos">Falsificación de firma o documentos</option>
                            </optgroup>
                            <option value="Otros">Otros (especificar)</option>
                        </select>
                        <input type="text" id="tipoConductaOtro" placeholder="Escriba el tipo de conducta..." style="width:100%;margin-top:8px;display:none;">
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Tipo de Falta *</label>
                        <select id="tipoFalta" required>
                            <option value="">Seleccione</option>
                            <option value="Leve">Leve</option>
                            <option value="Grave">Grave</option>
                            <option value="Muy Grave">Muy Grave</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Docente que Reporta *</label>
                        <input type="text" id="docenteReporta" required>
                    </div>
                </div>
                <div class="form-group">
                    <label>Descripción *</label>
                    <textarea id="descripcionIncidencia" required></textarea>
                </div>
                <div class="form-group">
                    <label>Acciones del Docente *</label>
                    <textarea id="accionesDocente" required></textarea>
                </div>
                <div class="form-group">
                    <label>Seguimiento UGC</label>
                    
                    <!-- Desplegable de acciones de seguimiento -->
                    <div id="accionesSeguimientoPanel" style="border:1px solid #d1d5db;border-radius:8px;margin-bottom:8px;background:white;overflow:hidden;">
                        <button type="button" onclick="toggleAccionesSeguimiento()"
                            style="width:100%;padding:10px 14px;background:#1e3a5f;color:white;border:none;cursor:pointer;text-align:left;font-size:0.9em;font-weight:600;display:flex;justify-content:space-between;align-items:center;">
                            <span>☑️ Seleccionar acciones de seguimiento</span>
                            <span id="accionesChevron" style="transition:transform 0.2s;">▼</span>
                        </button>
                        <div id="accionesDropdown" style="display:none;max-height:360px;overflow-y:auto;padding:12px 16px;box-sizing:border-box;">
                            
                            <!-- FASE 1 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:8px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">📋 FASE 1 — Recepción y Registro del Caso</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Recibí el reporte de la falta de parte de un docente, directivo o miembro de la comunidad educativa." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Recibí el reporte de la falta de parte de un docente, directivo o miembro de la comunidad educativa.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Clasifiqué la falta según el Manual de Convivencia: leve, grave o muy grave." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Clasifiqué la falta según el Manual de Convivencia: leve, grave o muy grave.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Abrí o actualicé el expediente disciplinario del estudiante, registrando fecha, descripción de los hechos y quien reportó." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Abrí o actualicé el expediente disciplinario del estudiante, registrando fecha, descripción de los hechos y quien reportó.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Verifiqué si el estudiante tenía antecedentes disciplinarios previos que lo clasificaran como reincidente." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Verifiqué si el estudiante tenía antecedentes disciplinarios previos que lo clasificaran como reincidente.</label>

                            <!-- FASE 2 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">👨‍👩‍👦 FASE 2 — Notificación a la Familia</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Cité por escrito a los padres, madres o tutores del estudiante para informarles formalmente de los hechos." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Cité por escrito a los padres, madres o tutores del estudiante para informarles formalmente de los hechos.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Notifiqué de forma confidencial a los representantes legales del estudiante afectado, en los casos que involucraron una víctima." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Notifiqué de forma confidencial a los representantes legales del estudiante afectado, en los casos que involucraron una víctima.</label>

                            <!-- FASE 3 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">🗣️ FASE 3 — Proceso Dialógico con el Estudiante</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Sostuve un diálogo reflexivo con el estudiante, permitiéndole presentar su versión de los hechos." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Sostuve un diálogo reflexivo con el estudiante, permitiéndole presentar su versión de los hechos.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Escuché sus descargos antes de aplicar cualquier medida correctiva o sanción." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Escuché sus descargos antes de aplicar cualquier medida correctiva o sanción.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Orienté al estudiante sobre las normas que incumplió, los artículos del Manual de Convivencia que aplican y las consecuencias de su conducta." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Orienté al estudiante sobre las normas que incumplió, los artículos del Manual de Convivencia que aplican y las consecuencias de su conducta.</label>

                            <!-- FASE 4 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">⚖️ FASE 4 — Aplicación de la Medida Correctiva o Sanción</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Apliqué la medida correctiva o sanción correspondiente al tipo de falta, conforme a los artículos 38, 43 y 48 del Manual de Convivencia." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Apliqué la medida correctiva o sanción correspondiente al tipo de falta, conforme a los artículos 38, 43 y 48 del Manual de Convivencia.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Escalé la sanción conforme a los artículos 39 y 44, en los casos donde se identificó reincidencia." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Escalé la sanción conforme a los artículos 39 y 44, en los casos donde se identificó reincidencia.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Documenté la sanción aplicada con todos sus detalles en el expediente del estudiante." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Documenté la sanción aplicada con todos sus detalles en el expediente del estudiante.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Obtuve la firma del estudiante y sus representantes como constancia de notificación y conocimiento de la sanción." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Obtuve la firma del estudiante y sus representantes como constancia de notificación y conocimiento de la sanción.</label>

                            <!-- FASE 5 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">🤝 FASE 5 — Acuerdos y Compromisos</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Establecí acuerdos concretos y verificables de mejora de conducta con el estudiante y su familia." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Establecí acuerdos concretos y verificables de mejora de conducta con el estudiante y su familia.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Fijé plazos de evaluación de dichos compromisos, vinculados al cierre de cada período escolar." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Fijé plazos de evaluación de dichos compromisos, vinculados al cierre de cada período escolar.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Registré todos los acuerdos y firmas en el expediente disciplinario." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Registré todos los acuerdos y firmas en el expediente disciplinario.</label>

                            <!-- FASE 6 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">🧠 FASE 6 — Acompañamiento Psicológico y Pedagógico</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Remití al estudiante al Departamento de Orientación y Psicología cuando la falta lo ameritó." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Remití al estudiante al Departamento de Orientación y Psicología cuando la falta lo ameritó.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Garanticé atención psicológica prioritaria al estudiante afectado en los casos que involucraron una víctima." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Garanticé atención psicológica prioritaria al estudiante afectado en los casos que involucraron una víctima.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Coordiné con los docentes el seguimiento académico del estudiante durante el proceso disciplinario." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Coordiné con los docentes el seguimiento académico del estudiante durante el proceso disciplinario.</label>

                            <!-- FASE 7 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">📢 FASE 7 — Comunicación Institucional</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Informé por escrito a la Dirección del Centro de todas las sanciones por faltas graves y muy graves." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Informé por escrito a la Dirección del Centro de todas las sanciones por faltas graves y muy graves.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Notifiqué al Departamento de Atención a la Diversidad del Distrito Educativo con copia al Director(a), en los casos que así lo requirieron, conforme al Art. 52." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Notifiqué al Departamento de Atención a la Diversidad del Distrito Educativo con copia al Director(a), en los casos que así lo requirieron, conforme al Art. 52.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Informé a la Dirección sobre la pertinencia de activar mecanismos legales bajo la Ley 136-03, en los casos que pudieron constituir ilícitos penales." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Informé a la Dirección sobre la pertinencia de activar mecanismos legales bajo la Ley 136-03, en los casos que pudieron constituir ilícitos penales.</label>

                            <!-- FASE 8 -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">🔁 FASE 8 — Seguimiento y Cierre del Caso</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Monitoreé el comportamiento del estudiante durante las semanas siguientes a la sanción." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Monitoreé el comportamiento del estudiante durante las semanas siguientes a la sanción.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Evalué al cierre de cada período el cumplimiento de los compromisos establecidos." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Evalué al cierre de cada período el cumplimiento de los compromisos establecidos.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Escalé las medidas y convoqué nuevamente a la familia en los casos donde se identificó incumplimiento." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Escalé las medidas y convoqué nuevamente a la familia en los casos donde se identificó incumplimiento.</label>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" value="Cerré el caso en el expediente una vez verificada la mejora de conducta, dejando constancia escrita de dicho cierre." style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;"> Cerré el caso en el expediente una vez verificada la mejora de conducta, dejando constancia escrita de dicho cierre.</label>

                            <!-- OTROS -->
                            <div style="font-weight:700;color:#1e3a5f;font-size:0.82em;margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid #e5e7eb;">✏️ Otros</div>
                            <label style="display:grid;grid-template-columns:18px 1fr;gap:8px;padding:5px 2px;cursor:pointer;font-size:0.88em;font-weight:normal;line-height:1.4;width:100%;box-sizing:border-box;"><input type="checkbox" class="accion-check" id="checkOtros" value="__otros__" style="width:16px;height:16px;margin:0;margin-top:2px;accent-color:#1e3a5f;cursor:pointer;flex-shrink:0;" onchange="toggleOtrosInput(this)"> Otra acción no listada (especificar abajo)</label>
                            <textarea id="otrosTexto" placeholder="Describe la acción adicional..." style="display:none;width:100%;margin-top:6px;padding:8px;border:1px solid #d1d5db;border-radius:6px;font-size:0.88em;resize:vertical;min-height:60px;"></textarea>

                            <!-- Botón aplicar -->
                            <div style="padding-top:12px;border-top:1px solid #e5e7eb;margin-top:10px;">
                                <button type="button" onclick="aplicarAccionesSeguimiento()"
                                    style="width:100%;padding:9px;background:#1e3a5f;color:white;border:none;border-radius:6px;font-size:0.88em;font-weight:600;cursor:pointer;">
                                    ✅ Aplicar acciones seleccionadas
                                </button>
                            </div>
                        </div>
                    </div>

                    <textarea id="seguimientoUGC" placeholder="Las acciones seleccionadas aparecerán aquí. También puedes escribir directamente."></textarea>
                    <button type="button" class="btn-regimen" onclick="toggleRegimenPanel()">
                        📚 Consultar Régimen Disciplinario
                    </button>
                </div>
                <button type="submit" class="btn btn-primary">💾 Registrar</button>
                <button type="button" class="btn btn-secondary" onclick="document.getElementById('formIncidencia').reset(); toggleTipoConductaOtro();">🔄 Limpiar</button>
            </form>
            
            <hr style="margin: 40px 0;">
            <h3>Consultar Incidencias</h3>
            <div class="search-bar">
                <div style="position:relative;flex:1;min-width:200px;">
                    <input type="text" id="buscarInc" data-sugerencias="sugerenciasBuscarInc" placeholder="🔍 Buscar estudiante..." style="width:100%;" oninput="buscarIncidencias()">
                    <div id="sugerenciasBuscarInc" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <select id="filtrarCursoInc" onchange="buscarIncidencias()">
                    <option value="">Todos los cursos</option>
                    ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
                <select id="filtrarTipo" onchange="buscarIncidencias()">
                    <option value="">Todos los tipos</option>
                    <option value="Leve">Leve</option>
                    <option value="Grave">Grave</option>
                    <option value="Muy Grave">Muy Grave</option>
                </select>
                <button class="btn" onclick="recargarIncidencias()" style="background:#17a2b8;color:white;">🔄 Recargar</button>
                <button class="btn btn-success" onclick="exportarIncidenciasPDF()">📥 Exportar</button>
            </div>
            <div class="table-container">
                <table id="tablaIncidencias">
                    <thead>
                        <tr>
                            <th>Fecha</th>
                            <th>Estudiante</th>
                            <th>Curso</th>
                            <th>Tipo</th>
                            <th>Docente</th>
                            <th>Tipo de Conducta</th>
                            <th>Descripción</th>
                            <th>Acciones</th>
                            <th>Seguimiento UGC</th>
                        </tr>
                    </thead>
                    <tbody id="bodyIncidencias"></tbody>
                </table>
            </div>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    document.getElementById('fechaIncidencia').value = new Date().toISOString().slice(0,16);
    
    // Usar setTimeout para asegurar que el DOM esté completamente renderizado
    setTimeout(() => {
        // SIEMPRE cargar estudiantes desde Google Sheets para tener datos actualizados
        if (CONFIG.urlEstudiantes) {
            console.log('Cargando estudiantes desde Google Sheets (Incidencias)...');
            cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes).then(datos => {
                if (datos && datos.length > 0) {
                    datosEstudiantes = datos;
                    console.log('Estudiantes cargados (Incidencias):', datosEstudiantes.length);
                    actualizarDatalistsEstudiantes();
                } else {
                    console.log('No se pudieron cargar estudiantes o la lista está vacía');
                    // Intentar usar datos locales si existen
                    if (datosEstudiantes.length > 0) {
                        actualizarDatalistsEstudiantes();
                    }
                }
            }).catch(error => {
                console.error('Error cargando estudiantes:', error);
                // Usar datos locales si hay error
                if (datosEstudiantes.length > 0) {
                    console.log('Usando estudiantes locales por error:', datosEstudiantes.length);
                    actualizarDatalistsEstudiantes();
                }
            });
        } else {
            console.log('No hay URL de estudiantes configurada. Usando datos locales:', datosEstudiantes.length);
            // Actualizar datalist con estudiantes locales
            if (datosEstudiantes.length > 0) {
                actualizarDatalistsEstudiantes();
            }
        }
    }, 100);
    
    // Mostrar mensaje de carga
    const tbody = document.getElementById('bodyIncidencias');
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#666;">📥 Cargando incidencias...</td></tr>';
    
    // Cargar datos desde Google Sheets
    if (CONFIG.urlIncidencias) {
        cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias).then(datos => {
            if (datos && datos.length > 0) {
                datosIncidencias = datos;
                cargarTablaIncidencias();
            } else {
                cargarTablaIncidencias();
            }
        }).catch(error => {
            console.error('Error:', error);
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#dc3545;">⚠️ Error al cargar datos. Por favor recarga la página.</td></tr>';
        });
    } else {
        cargarTablaIncidencias();
    }
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
        crearAutocompletadoBusqueda('buscarInc', 'sugerenciasBuscarInc', 'buscarIncidencias');
    }, 200);
}

// Funciones para autocompletado dinámico en Incidencias
function filtrarEstudiantesIncidencia() {
    const input = document.getElementById('nombreEstudianteInc');
    const sugerencias = document.getElementById('sugerenciasIncidencia');
    const texto = input.value.toLowerCase().trim();
    
    if (texto.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    // Filtrar estudiantes que coincidan
    const coincidencias = datosEstudiantes.filter(e => {
        const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
        return nombre.includes(texto);
    }).slice(0, 20); // Limitar a 20 resultados
    
    if (coincidencias.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    // Crear lista de sugerencias
    sugerencias.innerHTML = coincidencias.map(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        const curso = e['Curso'] || e.curso || '';
        // Escapar comillas para evitar problemas en onclick
        const nombreEscapado = nombre.replace(/'/g, "\\'");
        const cursoEscapado = curso.replace(/'/g, "\\'");
        return `<div onclick="seleccionarEstudianteIncidencia('${nombreEscapado}', '${cursoEscapado}')" 
                     style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;"
                     class="sugerencia-item" 
                     >
                    <strong>${nombre}</strong><br>
                    <small style="color:#666;">${curso}</small>
                </div>`;
    }).join('');
    
    sugerencias.style.display = 'block';
}

function mostrarSugerenciasIncidencia() {
    const input = document.getElementById('nombreEstudianteInc');
    if (input.value.trim().length > 0) {
        filtrarEstudiantesIncidencia();
    }
}

function seleccionarEstudianteIncidencia(nombre, curso) {
    const input = document.getElementById('nombreEstudianteInc');
    const cursoSelect = document.getElementById('cursoIncidencia');
    const sugerencias = document.getElementById('sugerenciasIncidencia');
    
    // Establecer valores
    input.value = nombre;
    cursoSelect.value = curso;
    
    // Indicador visual
    cursoSelect.style.background = '';
    setTimeout(() => {
        cursoSelect.style.background = '';
    }, 1000);
    
    // Ocultar sugerencias
    sugerencias.style.display = 'none';
}

function registrarIncidencia(e) {
    e.preventDefault();

    // Verificar si estamos en modo edición
    const modoEdicion = document.getElementById('formIncidencia').dataset.modoEdicion;
    const indiceEdicion = document.getElementById('formIncidencia').dataset.indiceEdicion;

    // Si el tipo de conducta es "Otros", usar el texto escrito en el campo libre
    let _tipoConducta = document.getElementById('tipoConducta').value;
    if (_tipoConducta === 'Otros') {
        const _otroEl = document.getElementById('tipoConductaOtro');
        const _otro = _otroEl ? _otroEl.value.trim() : '';
        if (!_otro) { alert('⚠️ Escriba el tipo de conducta (seleccionó "Otros").'); return; }
        _tipoConducta = _otro;
    }

const inc = {
    'Fecha y Hora': document.getElementById('fechaIncidencia').value,
    'Nombre Estudiante': document.getElementById('nombreEstudianteInc').value,
    'Curso': document.getElementById('cursoIncidencia').value,
    'Tipo de falta': document.getElementById('tipoFalta').value,
    'Docente': document.getElementById('docenteReporta').value,
    'Tipo de Conducta': _tipoConducta,
    'Descripción': document.getElementById('descripcionIncidencia').value,
    'Acciones Docente': document.getElementById('accionesDocente').value,
    'Seguimiento UGC': document.getElementById('seguimientoUGC').value,
    'Año Escolar': ANIO_ACTIVO
};
    
    // Solo es una EDICIÓN real si seguimos en modo edición Y el estudiante del
    // formulario coincide con el de la fila que se abrió. Si el estudiante cambió,
    // el usuario está registrando otra incidencia: se AGREGA al final (no sobrescribe).
    const _incEdit = (modoEdicion === 'true') ? datosIncidencias[parseInt(indiceEdicion)] : null;
    const _esEdicionReal = !!_incEdit && normalizarNombreCmp(_incEdit['Nombre Estudiante'] || _incEdit.estudiante || '') === normalizarNombreCmp(inc['Nombre Estudiante'] || '');

    if (_esEdicionReal) {
        // Actualizar incidencia existente
        const incExistente = _incEdit;
        // Conservar la fila real de la hoja para actualizar el registro correcto
        if (incExistente && incExistente._fila != null) inc._fila = incExistente._fila;
        datosIncidencias[parseInt(indiceEdicion)] = inc;
        if (CONFIG.urlIncidencias) enviarGoogleSheets(CONFIG.urlIncidencias, inc, 'actualizar', parseInt(indiceEdicion));
        mostrarAlerta('alertIncidencias', '✅ Incidencia actualizada correctamente');

        // Salir del modo edición
        document.getElementById('formIncidencia').dataset.modoEdicion = 'false';
        document.getElementById('formIncidencia').dataset.indiceEdicion = '';

        // Cambiar texto del botón de vuelta
        const btnSubmit = document.querySelector('#formIncidencia button[type="submit"]');
        if (btnSubmit) btnSubmit.textContent = 'Registrar Incidencia';

        // Ocultar botón cancelar
        const btnCancelar = document.getElementById('btnCancelarEdicion');
        if (btnCancelar) btnCancelar.style.display = 'none';
    } else {
        // Registrar nueva incidencia (append al final).
        // Aseguramos salir de cualquier modo edición que hubiera quedado activo.
        document.getElementById('formIncidencia').dataset.modoEdicion = 'false';
        document.getElementById('formIncidencia').dataset.indiceEdicion = '';
        const _btnSub = document.querySelector('#formIncidencia button[type="submit"]');
        if (_btnSub) _btnSub.textContent = 'Registrar Incidencia';
        const _btnCan = document.getElementById('btnCancelarEdicion');
        if (_btnCan) _btnCan.style.display = 'none';
        delete inc._fila; // por si acaso, un registro nuevo nunca lleva fila
        datosIncidencias.push(inc);
        if (CONFIG.urlIncidencias) enviarGoogleSheets(CONFIG.urlIncidencias, inc);
        mostrarAlerta('alertIncidencias', '✅ Incidencia registrada');
        
        // Crear notificación en Google Sheets (si está disponible)
        if (typeof notificarNuevaIncidencia === 'function') {
            const estudiante = inc['Nombre Estudiante'];
            const tipoFalta = inc['Tipo de falta'];
            const tipoConducta = inc['Tipo de Conducta'];
            const docente = inc['Docente'];
            const curso = inc['Curso'] || inc['curso'] || '';
            notificarNuevaIncidencia(estudiante, tipoFalta, tipoConducta, docente, curso);
        }

        // Fase 2: si el estudiante está condicional vigente, avisar y ofrecer marcar Incumplido
        if (typeof alertarCondicionalIncidencia === 'function') {
            alertarCondicionalIncidencia(inc['Nombre Estudiante'], inc['Tipo de falta']);
        }
    }
    
    document.getElementById('formIncidencia').reset();
    toggleTipoConductaOtro(); // Ocultar campo "Otros" tras limpiar
    cargarTablaIncidencias();
    buscarIncidencias(); // Actualizar tabla de búsqueda también
    actualizarEstadisticasConductas(); // Actualizar estadísticas de conductas
}

function editarIncidencia(indice) {
    const inc = datosIncidencias[indice];
    if (!inc) return;
    
    // Scroll al formulario
    document.querySelector('#formIncidencia').scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    // 🆕 CONVERTIR FECHA AL FORMATO datetime-local (YYYY-MM-DDTHH:mm)
    let fechaFormateada = '';
    if (inc['Fecha y Hora']) {
        try {
            const fecha = new Date(inc['Fecha y Hora']);
            if (!isNaN(fecha.getTime())) {
                // Formato: YYYY-MM-DDTHH:mm
                const año = fecha.getFullYear();
                const mes = String(fecha.getMonth() + 1).padStart(2, '0');
                const dia = String(fecha.getDate()).padStart(2, '0');
                const horas = String(fecha.getHours()).padStart(2, '0');
                const minutos = String(fecha.getMinutes()).padStart(2, '0');
                fechaFormateada = `${año}-${mes}-${dia}T${horas}:${minutos}`;
            }
        } catch (error) {
            console.error('Error al formatear fecha:', error);
        }
    }
    
    // Llenar el formulario con los datos
    document.getElementById('fechaIncidencia').value = fechaFormateada;
    document.getElementById('nombreEstudianteInc').value = inc['Nombre Estudiante'] || '';
    document.getElementById('cursoIncidencia').value = inc['Curso'] || '';
    document.getElementById('tipoFalta').value = inc['Tipo de falta'] || '';
    document.getElementById('docenteReporta').value = inc['Docente'] || '';
    (function() {
        const _selTC = document.getElementById('tipoConducta');
        const _otroTC = document.getElementById('tipoConductaOtro');
        const _valTC = inc['Tipo de Conducta'] || inc['Tipo de conducta'] || '';
        const _opciones = Array.from(_selTC.options).map(o => o.value);
        if (_valTC && _opciones.indexOf(_valTC) === -1) {
            // Valor personalizado: seleccionar "Otros" y mostrar el texto
            _selTC.value = 'Otros';
            if (_otroTC) { _otroTC.style.display = 'block'; _otroTC.value = _valTC; }
        } else {
            _selTC.value = _valTC;
            if (_otroTC) { _otroTC.style.display = 'none'; _otroTC.value = ''; }
        }
    })();
    document.getElementById('descripcionIncidencia').value = inc['Descripción'] || '';
    document.getElementById('accionesDocente').value = inc['Acciones Docente'] || '';
    document.getElementById('seguimientoUGC').value = inc['Seguimiento UGC'] || '';
    
    // Marcar el formulario como en modo edición
    document.getElementById('formIncidencia').dataset.modoEdicion = 'true';
    document.getElementById('formIncidencia').dataset.indiceEdicion = indice;
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formIncidencia button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = '✅ Actualizar Incidencia';
    
    // Mostrar botón cancelar si no existe
    let btnCancelar = document.getElementById('btnCancelarEdicion');
    if (!btnCancelar) {
        btnCancelar = document.createElement('button');
        btnCancelar.id = 'btnCancelarEdicion';
        btnCancelar.type = 'button';
        btnCancelar.className = 'btn btn-secondary';
        btnCancelar.textContent = '🔄 Cancelar';
        btnCancelar.style.marginLeft = '10px';
        btnCancelar.onclick = cancelarEdicionIncidencia;
        btnSubmit.parentNode.appendChild(btnCancelar);
    } else {
        btnCancelar.style.display = 'inline-block';
    }
    
    // Resaltar el formulario
    const form = document.getElementById('formIncidencia');
    form.style.background = '';
    setTimeout(() => {
        form.style.background = '';
    }, 2000);
    
    // Mostrar mensaje informativo
    mostrarAlerta('alertIncidencias', '✏️ Editando incidencia. Realiza los cambios y guarda.', 'info');
}

function cancelarEdicionIncidencia() {
    // Limpiar formulario
    document.getElementById('formIncidencia').reset();
    toggleTipoConductaOtro(); // Ocultar campo "Otros" tras limpiar

    // Salir del modo edición
    document.getElementById('formIncidencia').dataset.modoEdicion = 'false';
    document.getElementById('formIncidencia').dataset.indiceEdicion = '';
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formIncidencia button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = 'Registrar Incidencia';
    
    // Ocultar botón cancelar
    const btnCancelar = document.getElementById('btnCancelarEdicion');
    if (btnCancelar) btnCancelar.style.display = 'none';
    
    // Ocultar alerta
    document.getElementById('alertIncidencias').style.display = 'none';
}


function cargarTablaIncidencias() {
    const tbody = document.getElementById('bodyIncidencias');
    if (datosIncidencias.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:40px;color:#999;">No hay incidencias</td></tr>';
        return;
    }
    tbody.innerHTML = datosIncidencias.map((inc, i) => {
        const fecha = inc['Fecha y Hora'] || inc.fecha || '';
        const estudiante = inc['Nombre Estudiante'] || inc.estudiante || '';
        const curso = inc['Curso'] || inc.curso || '';
        const tipo = inc['Tipo de falta'] || inc.tipoFalta || '';
        const docente = inc['Docente'] || inc.docente || '';
        const tipoConducta = inc['Tipo de Conducta'] || inc['Tipo de conducta'] || inc.tipoConducta || '-';
        const descripcion = inc['Descripción'] || inc.descripcion || '';
        const acciones = inc['Acciones Docente'] || inc.acciones || '';
        const seguimiento = inc['Seguimiento UGC'] || inc.seguimiento || '';
        
        return `
        <tr onclick="editarIncidencia(${i})" style="cursor:pointer;" title="Click para editar">
            <td>${fecha ? new Date(fecha).toLocaleDateString('es-DO') : ''}</td>
            <td><strong>${estudiante}</strong></td>
            <td>${curso}</td>
            <td><span class="status-badge badge-${tipo.toLowerCase().replace(' ', '-')}">${tipo}</span></td>
            <td>${docente}</td>
            <td style="white-space:normal;max-width:150px;">${tipoConducta}</td>
            <td style="white-space:normal;max-width:250px;">${descripcion}</td>
            <td style="white-space:normal;max-width:200px;">${acciones || '-'}</td>
            <td style="white-space:normal;max-width:200px;">${seguimiento || '-'}</td>
        </tr>
    `;
    }).join('');
}

function buscarIncidencias() {
    const buscar = document.getElementById('buscarInc').value.toLowerCase().trim();
    const curso = document.getElementById('filtrarCursoInc').value;
    const tipo = document.getElementById('filtrarTipo').value;
    
    const filtrados = datosIncidencias.filter(inc => {
        const estudiante = (inc['Nombre Estudiante'] || inc.estudiante || '').toLowerCase();
        const cursoInc = inc['Curso'] || inc.curso || '';
        const tipoFalta = inc['Tipo de falta'] || inc.tipoFalta || '';
        
        const matchNombre = !buscar || estudiante.includes(buscar);
        const matchCurso = !curso || curso === 'Todos los cursos' || cursoInc === curso;
        const matchTipo = !tipo || tipo === 'Todos los tipos' || tipoFalta === tipo;
        return matchNombre && matchCurso && matchTipo;
    });
    
    const tbody = document.getElementById('bodyIncidencias');
    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:40px;color:#999;">No se encontraron resultados</td></tr>';
        return;
    }
    tbody.innerHTML = filtrados.map((inc, index) => {
        const fecha = inc['Fecha y Hora'] || inc.fecha || '';
        const estudiante = inc['Nombre Estudiante'] || inc.estudiante || '';
        const curso = inc['Curso'] || inc.curso || '';
        const tipo = inc['Tipo de falta'] || inc.tipoFalta || '';
        const docente = inc['Docente'] || inc.docente || '';
        const tipoConducta = inc['Tipo de Conducta'] || inc['Tipo de conducta'] || inc.tipoConducta || '-';
        const descripcion = inc['Descripción'] || inc.descripcion || '';
        const acciones = inc['Acciones Docente'] || inc.acciones || '';
        const seguimiento = inc['Seguimiento UGC'] || inc.seguimiento || '';
        
        // Encontrar el índice real en datosIncidencias
        const indiceReal = datosIncidencias.findIndex(i => i === inc);
        
        return `
        <tr onclick="editarIncidencia(${indiceReal})" style="cursor:pointer;" title="Click para editar">
            <td>${fecha ? new Date(fecha).toLocaleDateString('es-DO') : ''}</td>
            <td><strong>${estudiante}</strong></td>
            <td>${curso}</td>
            <td><span class="status-badge badge-${tipo.toLowerCase().replace(' ', '-')}">${tipo}</span></td>
            <td>${docente}</td>
            <td style="white-space:normal;max-width:150px;">${tipoConducta}</td>
            <td style="white-space:normal;max-width:250px;">${descripcion}</td>
            <td style="white-space:normal;max-width:200px;">${acciones || '-'}</td>
            <td style="white-space:normal;max-width:200px;">${seguimiento || '-'}</td>
        </tr>
    `;
    }).join('');
}

function exportarIncidencias() {
    if (datosIncidencias.length === 0) return alert('No hay datos');
    const ws = XLSX.utils.json_to_sheet(datosIncidencias);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Incidencias");
    XLSX.writeFile(wb, `Incidencias_${new Date().toISOString().split('T')[0]}.xlsx`);
}

// ==================
// MODAL TARDANZAS
// ==================
function crearModalTardanzas() {
    const html = `
<div id="modalTardanzas" class="modal" style="display:block;">
    <style>
        /* Alto uniforme para todas las filas de tardanzas (con o sin botones/citación) */
        #bodyTardanzas td { height:42px; padding-top:6px !important; padding-bottom:6px !important; vertical-align:middle; }
        /* La celda de Acción (botones inline-block) genera espacio fantasma por la
           línea base; line-height:0 + botones un poco más compactos igualan el alto. */
        #bodyTardanzas td:last-child { line-height:0; }
        #bodyTardanzas td:last-child .btn { vertical-align:middle; padding-top:2px !important; padding-bottom:2px !important; }
    </style>
    <div class="modal-content">
        <div class="modal-header">
            <h2>⏰ Registro de Tardanzas</h2>
            <span class="close" onclick="closeModal('modalTardanzas')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertTardanzas" style="display:none;"></div>
            
            <h3>Registrar Tardanza</h3>
            <form id="formTardanza" onsubmit="registrarTardanza(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label>Fecha *</label>
                        <input type="date" id="fechaTardanza" required>
                    </div>
                    <div class="form-group" style="position:relative;">
                        <label>Estudiante *</label>
                        <input type="text" 
                               id="estudianteTard" 
                               required 
                               autocomplete="off"
                               oninput="filtrarEstudiantesTardanza()"
                               onfocus="mostrarSugerenciasTardanza()"
                               placeholder="Escribe el nombre del estudiante...">
                        <div id="sugerenciasTardanza" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                    </div>
                    <div class="form-group">
                        <label>Curso *</label>
                        <select id="cursoTard" required>
                            <option value="">Seleccione</option>
                            ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <button type="submit" class="btn btn-primary">💾 Registrar</button>
            </form>
            
            <div id="contadorTardanzas" style="display:none;margin:20px 0;padding:15px;background:#fff3cd;border-radius:8px;">
                <h4>Resumen</h4>
                <p><strong>Estudiante:</strong> <span id="estNombre"></span></p>
                <p><strong>Tardanzas del mes:</strong> <span id="totalMes"></span></p>
                <p><strong>Acción:</strong> <span id="accionReq"></span></p>
                <button class="btn btn-success" id="btnCircular" style="display:none;" onclick="generarCircular()">📄 Generar Circular</button>
            </div>
            
            <hr style="margin: 40px 0;">
            <h3>Consultar Tardanzas</h3>
            
            <!-- Radio buttons para filtro de tardanzas -->
            <div style="background:#f8f9fa;padding:15px;border-radius:10px;margin-bottom:20px;">
                <label style="font-weight:600;margin-bottom:10px;display:block;color:#333;">
                    📊 Filtro por Cantidad de Tardanzas en un Mes:
                </label>
                <div style="display:flex;gap:30px;flex-wrap:wrap;">
                    <label style="display:flex;align-items:center;cursor:pointer;">
                        <input type="radio" name="filtroTardanzas" value="todas" checked onchange="aplicarFiltroTardanzas()" style="margin-right:8px;cursor:pointer;width:18px;height:18px;">
                        <span style="font-size:1em;">Todas las tardanzas</span>
                    </label>
                    <label style="display:flex;align-items:center;cursor:pointer;">
                        <input type="radio" name="filtroTardanzas" value="3" onchange="aplicarFiltroTardanzas()" style="margin-right:8px;cursor:pointer;width:18px;height:18px;">
                        <span style="font-size:1em;">⚠️ Exactamente 3 tardanzas</span>
                    </label>
                    <label style="display:flex;align-items:center;cursor:pointer;">
                        <input type="radio" name="filtroTardanzas" value="mas3" onchange="aplicarFiltroTardanzas()" style="margin-right:8px;cursor:pointer;width:18px;height:18px;">
                        <span style="font-size:1em;">🚨 Más de 3 tardanzas</span>
                    </label>
                    <label style="display:flex;align-items:center;cursor:pointer;gap:4px;">
                        <input type="radio" name="filtroTardanzas" value="mas10" onchange="aplicarFiltroTardanzas()" style="margin-right:8px;cursor:pointer;width:18px;height:18px;">
                        <span style="font-size:1em;">🔴 Más de 12 tardanzas acumuladas</span>
                    </label>
                </div>
            </div>
            
            <div class="search-bar">
                <div style="position:relative;flex:1;min-width:200px;">
                    <input type="text" id="buscarTard" data-sugerencias="sugerenciasBuscarTard" placeholder="🔍 Buscar estudiante..." style="width:100%;" oninput="buscarTardanzas()">
                    <div id="sugerenciasBuscarTard" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <select id="filtrarCursoTard" onchange="buscarTardanzas()">
                    <option value="">Todos los cursos</option>
                    ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
                <select id="filtrarMesTard" onchange="buscarTardanzas()">
                    <option value="">Todos los meses</option>
                    <option value="Enero">Enero</option>
                    <option value="Febrero">Febrero</option>
                    <option value="Marzo">Marzo</option>
                    <option value="Abril">Abril</option>
                    <option value="Mayo">Mayo</option>
                    <option value="Junio">Junio</option>
                    <option value="Julio">Julio</option>
                    <option value="Agosto">Agosto</option>
                    <option value="Septiembre">Septiembre</option>
                    <option value="Octubre">Octubre</option>
                    <option value="Noviembre">Noviembre</option>
                    <option value="Diciembre">Diciembre</option>
                </select>
                <button class="btn" onclick="recargarTardanzas()" style="background:#17a2b8;color:white;">🔄 Recargar</button>
                <button class="btn btn-success" onclick="exportarTardanzasPDF()">📥 Exportar</button>
            </div>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Fecha</th>
                            <th>Estudiante</th>
                            <th>Curso</th>
                            <th>Mes</th>
                            <th>Total Mes</th>
                            <th>Citación</th>
                            <th>Acción</th>
                        </tr>
                    </thead>
                    <tbody id="bodyTardanzas"></tbody>
                </table>
            </div>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    document.getElementById('fechaTardanza').value = new Date().toISOString().split('T')[0];
    
    // Usar setTimeout para asegurar que el DOM esté completamente renderizado
    setTimeout(() => {
        // SIEMPRE cargar estudiantes desde Google Sheets para tener datos actualizados
        if (CONFIG.urlEstudiantes) {
            console.log('Cargando estudiantes desde Google Sheets...');
            cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes).then(datos => {
                if (datos && datos.length > 0) {
                    datosEstudiantes = datos;
                    console.log('Estudiantes cargados:', datosEstudiantes.length);
                    actualizarDatalistsEstudiantes();
                } else {
                    console.log('No se pudieron cargar estudiantes o la lista está vacía');
                    // Intentar usar datos locales si existen
                    if (datosEstudiantes.length > 0) {
                        actualizarDatalistsEstudiantes();
                    }
                }
            }).catch(error => {
                console.error('Error cargando estudiantes:', error);
                // Usar datos locales si hay error
                if (datosEstudiantes.length > 0) {
                    console.log('Usando estudiantes locales por error:', datosEstudiantes.length);
                    actualizarDatalistsEstudiantes();
                }
            });
        } else {
            console.log('No hay URL de estudiantes configurada. Usando datos locales:', datosEstudiantes.length);
            // Actualizar datalist con estudiantes locales
            if (datosEstudiantes.length > 0) {
                actualizarDatalistsEstudiantes();
            }
        }
    }, 100);
    
    // Mostrar mensaje de carga
    const tbody = document.getElementById('bodyTardanzas');
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:40px;color:#666;">📥 Cargando tardanzas...</td></tr>';
    
    // Cargar datos desde Google Sheets
    if (CONFIG.urlTardanzas) {
        cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas).then(datos => {
            if (datos && datos.length > 0) {
                datosTardanzas = datos;
                cargarTablaTardanzas();
            } else {
                cargarTablaTardanzas();
            }
        }).catch(error => {
            console.error('Error:', error);
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:40px;color:#dc3545;">⚠️ Error al cargar datos. Por favor recarga la página.</td></tr>';
        });
    } else {
        cargarTablaTardanzas();
    }
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
        crearAutocompletadoBusqueda('buscarTard', 'sugerenciasBuscarTard', 'buscarTardanzas');
    }, 200);
}

function autocompletarCursoTardanza() {
    const nombreEstudiante = document.getElementById('estudianteTard').value.trim();
    const cursoSelect = document.getElementById('cursoTard');
    
    // Si el campo está vacío, limpiar el select
    if (!nombreEstudiante) {
        cursoSelect.value = '';
        return;
    }
    
    // Buscar el estudiante en la lista (búsqueda exacta)
    // Probar con ambos formatos de nombre
    const estudiante = datosEstudiantes.find(e => {
        const nombreCompleto = e['Nombre Completo'] || e.nombre || '';
        return nombreCompleto === nombreEstudiante;
    });
    
    if (estudiante) {
        const curso = estudiante['Curso'] || estudiante.curso || '';
        if (curso) {
            // Auto-seleccionar el curso
            cursoSelect.value = curso;
            
            // Cambiar color del select para indicar que se autocompletó
            cursoSelect.style.background = '';
            setTimeout(() => {
                cursoSelect.style.background = '';
            }, 1000);
        }
    } else {
        // Si no se encuentra exactamente, intentar búsqueda parcial
        const estudianteParcial = datosEstudiantes.find(e => {
            const nombreCompleto = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
            return nombreCompleto.includes(nombreEstudiante.toLowerCase());
        });
        
        if (estudianteParcial) {
            const curso = estudianteParcial['Curso'] || estudianteParcial.curso || '';
            if (curso) {
                cursoSelect.value = curso;
                cursoSelect.style.background = ''; // Color amarillo para indicar coincidencia parcial
                setTimeout(() => {
                    cursoSelect.style.background = '';
                }, 1000);
            }
        } else {
            // Si no se encuentra, limpiar el select
            cursoSelect.value = '';
        }
    }
}

// Funciones para autocompletado dinámico en Tardanzas
function filtrarEstudiantesTardanza() {
    const input = document.getElementById('estudianteTard');
    const sugerencias = document.getElementById('sugerenciasTardanza');
    const texto = input.value.toLowerCase().trim();
    
    if (texto.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    // Filtrar estudiantes que coincidan
    const coincidencias = datosEstudiantes.filter(e => {
        const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
        return nombre.includes(texto);
    }).slice(0, 20); // Limitar a 20 resultados
    
    if (coincidencias.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    // Crear lista de sugerencias
    sugerencias.innerHTML = coincidencias.map(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        const curso = e['Curso'] || e.curso || '';
        // Escapar comillas para evitar problemas en onclick
        const nombreEscapado = nombre.replace(/'/g, "\\'");
        const cursoEscapado = curso.replace(/'/g, "\\'");
        return `<div onclick="seleccionarEstudianteTardanza('${nombreEscapado}', '${cursoEscapado}')" 
                     style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;"
                     class="sugerencia-item" 
                     >
                    <strong>${nombre}</strong><br>
                    <small style="color:#666;">${curso}</small>
                </div>`;
    }).join('');
    
    sugerencias.style.display = 'block';
}

function mostrarSugerenciasTardanza() {
    const input = document.getElementById('estudianteTard');
    if (input.value.trim().length > 0) {
        filtrarEstudiantesTardanza();
    }
}

function seleccionarEstudianteTardanza(nombre, curso) {
    const input = document.getElementById('estudianteTard');
    const cursoSelect = document.getElementById('cursoTard');
    const sugerencias = document.getElementById('sugerenciasTardanza');
    
    // Establecer valores
    input.value = nombre;
    cursoSelect.value = curso;
    
    // Indicador visual
    cursoSelect.style.background = '';
    setTimeout(() => {
        cursoSelect.style.background = '';
    }, 1000);
    
    // Ocultar sugerencias
    sugerencias.style.display = 'none';
}

// ==================
// FUNCIONES GENÉRICAS DE AUTOCOMPLETADO PARA BÚSQUEDAS
// ==================

// Autocompletado genérico para campos de búsqueda de estudiantes
function crearAutocompletadoBusqueda(inputId, sugerenciasId, callbackSeleccion) {
    const input = document.getElementById(inputId);
    const contenedorSugerencias = document.getElementById(sugerenciasId);
    
    if (!input || !contenedorSugerencias) return;
    
    input.addEventListener('input', function() {
        const texto = this.value.toLowerCase().trim();
        
        if (texto.length === 0) {
            contenedorSugerencias.style.display = 'none';
            return;
        }
        
        const coincidencias = datosEstudiantes.filter(e => {
            const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
            return nombre.includes(texto);
        }).slice(0, 15);
        
        if (coincidencias.length === 0) {
            contenedorSugerencias.style.display = 'none';
            return;
        }
        
        contenedorSugerencias.innerHTML = coincidencias.map(e => {
            const nombre = e['Nombre Completo'] || e.nombre || '';
            const curso = e['Curso'] || e.curso || '';
            const nombreEscapado = nombre.replace(/'/g, "\\'");
            return `<div onclick="seleccionarEstudianteBusqueda('${inputId}', '${sugerenciasId}', '${nombreEscapado}', '${callbackSeleccion || ''}')" 
                         style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;"
                         class="sugerencia-item" 
                         >
                        <strong>${nombre}</strong><br>
                        <small style="color:#666;">${curso}</small>
                    </div>`;
        }).join('');
        
        contenedorSugerencias.style.display = 'block';
    });
    
    input.addEventListener('focus', function() {
        if (this.value.trim().length > 0) {
            input.dispatchEvent(new Event('input'));
        }
    });
}

function seleccionarEstudianteBusqueda(inputId, sugerenciasId, nombre, callback) {
    const input = document.getElementById(inputId);
    const sugerencias = document.getElementById(sugerenciasId);
    
    if (input) input.value = nombre;
    if (sugerencias) sugerencias.style.display = 'none';
    
    // Si hay callback como string, ejecutarlo
    if (callback && typeof callback === 'string') {
        if (callback === 'buscarIncidencias') {
            buscarIncidencias();
        } else if (callback === 'buscarTardanzas') {
            buscarTardanzas();
        } else if (callback === 'buscarReuniones') {
            buscarReuniones();
        } else if (callback === 'buscarEstudiantes') {
            buscarEstudiantes();
        } else if (callback === 'buscarContactos') {
            buscarContactos();
        }
    } else if (callback && typeof callback === 'function') {
        callback(nombre);
    }
}

// Cerrar sugerencias al hacer clic fuera
document.addEventListener('click', function(e) {
    // Cerrar sugerencias de Tardanzas
    const sugerenciasTardanza = document.getElementById('sugerenciasTardanza');
    const inputTardanza = document.getElementById('estudianteTard');
    if (sugerenciasTardanza && inputTardanza && e.target !== inputTardanza && !sugerenciasTardanza.contains(e.target)) {
        sugerenciasTardanza.style.display = 'none';
    }
    
    // Cerrar sugerencias de Incidencias
    const sugerenciasIncidencia = document.getElementById('sugerenciasIncidencia');
    const inputIncidencia = document.getElementById('nombreEstudianteInc');
    if (sugerenciasIncidencia && inputIncidencia && e.target !== inputIncidencia && !sugerenciasIncidencia.contains(e.target)) {
        sugerenciasIncidencia.style.display = 'none';
    }
    
    // Cerrar sugerencias de Reuniones
    const sugerenciasReunion = document.getElementById('sugerenciasReunion');
    const inputReunion = document.getElementById('estudianteReunion');
    if (sugerenciasReunion && inputReunion && e.target !== inputReunion && !sugerenciasReunion.contains(e.target)) {
        sugerenciasReunion.style.display = 'none';
    }
    
    // Cerrar todas las sugerencias de búsqueda genéricas
    ['sugerenciasBuscarTard', 'sugerenciasBuscarInc', 'sugerenciasBuscarCont', 'sugerenciasBuscarEst', 'sugerenciasBuscarReun', 'sugerenciasReporte'].forEach(id => {
        const sugerencias = document.getElementById(id);
        if (sugerencias && !sugerencias.contains(e.target)) {
            const inputs = document.querySelectorAll(`input[data-sugerencias="${id}"]`);
            let clickEnInput = false;
            inputs.forEach(input => {
                if (e.target === input) clickEnInput = true;
            });
            if (!clickEnInput) {
                sugerencias.style.display = 'none';
            }
        }
    });
});

function registrarTardanza(e) {
    e.preventDefault();
    // Evitar doble/triple envío por clics repetidos
    if (window._guardandoTardanza) return;
    window._guardandoTardanza = true;
    setTimeout(function(){ window._guardandoTardanza = false; }, 1500);
    const fecha = document.getElementById('fechaTardanza').value;
    const estudiante = document.getElementById('estudianteTard').value;
    const curso = document.getElementById('cursoTard').value;
    
    const fechaObj = new Date(fecha);
    const mes = fechaObj.toLocaleString('es', {month: 'long'});
    const año = fechaObj.getFullYear();
    
    const tard = {
        'Fecha': fecha,
        'Nombre Estudiante': estudiante,
        'Curso': curso,
        'Mes': mes,
        'Año': año,
        'Año Escolar': ANIO_ACTIVO
    };
    
    datosTardanzas.push(tard);
    if (CONFIG.urlTardanzas) enviarGoogleSheets(CONFIG.urlTardanzas, tard);
    
    // Contar tardanzas del mes - usar nombres de campos correctos
    const tardanzasMes = datosTardanzas.filter(t => {
        const estT = t['Nombre Estudiante'] || t.estudiante || '';
        const mesT = t['Mes'] || t.mes || '';
        const añoT = t['Año'] || t.año || '';
        return estT === estudiante && mesT === mes && añoT == año;
    }).length;
    
    document.getElementById('contadorTardanzas').style.display = 'block';
    document.getElementById('estNombre').textContent = estudiante;
    document.getElementById('totalMes').textContent = tardanzasMes;
    
    if (tardanzasMes >= 3) {
        document.getElementById('accionReq').textContent = tardanzasMes === 3 ? 'Citar padres por escrito' : 'Llamar y citar padres';
        document.getElementById('btnCircular').style.display = 'inline-block';
        document.getElementById('btnCircular').dataset.estudiante = estudiante;
        document.getElementById('btnCircular').dataset.curso = curso;
        document.getElementById('btnCircular').dataset.mes = mes;
        document.getElementById('btnCircular').dataset.año = año;
    } else {
        document.getElementById('accionReq').textContent = 'Sin acción requerida';
        document.getElementById('btnCircular').style.display = 'none';
    }
    
    mostrarAlerta('alertTardanzas', '✅ Tardanza registrada');
    document.getElementById('formTardanza').reset();
    cargarTablaTardanzas();
}

// ============================================================
// ENLACE TARDANZAS ↔ CITACIÓN
// Al enviar el WhatsApp de tardanzas se crea sola una citación;
// y la columna "Citación" de Tardanzas muestra, leyendo las
// citaciones, si el padre asistió o no. Clave: estudiante+mes+año.
// ============================================================
let _cargandoCitTard = false;
function _asegurarCitacionesParaTardanzas() {
    if (_cargandoCitTard) return;
    if (Array.isArray(datosCitaciones) && datosCitaciones.length) return;
    if (!CONFIG.urlCitaciones) return;
    _cargandoCitTard = true;
    cargarDatosDesdeGoogleSheets(CONFIG.urlCitaciones).then(d => {
        datosCitaciones = Array.isArray(d) ? d : [];
        _cargandoCitTard = false;
        if (document.getElementById('bodyTardanzas')) cargarTablaTardanzas();
    }).catch(() => { _cargandoCitTard = false; });
}

// ¿La citación 'c' corresponde a ese mes/año de tardanzas?
// Funciona con o sin columnas de enlace: si no están, lo deduce de Observaciones.
function _citacionCoincideMesAnio(c, mes, anio) {
    const mesL = String(mes || '').toLowerCase().trim();
    const anioS = String(anio || '').trim();
    const cMes = String(c['Mes Tardanza'] || '').toLowerCase().trim();
    const cAnio = String(c['Año Tardanza'] || '').trim();
    if (cMes) return cMes === mesL && (!cAnio || cAnio === anioS);
    const obs = String(c['Observaciones'] || '').toLowerCase();
    const m = obs.match(/en\s+([a-záéíóúñ]+)\s+(\d{4})/);
    if (m) return m[1] === mesL && m[2] === anioS;
    const f = String(c['Fecha de la cita'] || c['Fecha de citación'] || '');
    return !!anioS && f.includes(anioS);
}

// Devuelve la citación de tardanzas MÁS RECIENTE de un estudiante en un mes/año
// (para mostrar en la columna Citación el estado de la última citación).
function _citacionDeTardanza(estudiante, mes, anio) {
    const objetivo = normalizarNombreCmp(estudiante);
    const matches = (datosCitaciones || []).filter(c =>
        normalizarNombreCmp(c['Estudiante'] || '') === objetivo &&
        String(c['Motivo'] || '').toLowerCase().includes('tardanza') &&
        _citacionCoincideMesAnio(c, mes, anio));
    return matches.length ? matches[matches.length - 1] : null;
}

// Devuelve el HTML de la celda "Citación" de la tabla de tardanzas.
function _celdaCitacionTardanza(estudiante, mes, anio, total) {
    if (Number(total) < 3) return '<span style="color:#999;">—</span>';
    const c = _citacionDeTardanza(estudiante, mes, anio);
    if (!c) return '<span style="color:#9aa6b2;font-size:0.8em;">— sin citar —</span>';
    const a = c['Asistencia'] || 'Pendiente';
    const color = (typeof colorAsistencia === 'function') ? colorAsistencia(a) : '#f59e0b';
    return `<span style="background:${color};color:white;padding:3px 9px;border-radius:12px;font-size:0.78em;white-space:nowrap;">${a}</span>`;
}

// Crea automáticamente la citación al enviar el WhatsApp de tardanzas.
async function _registrarCitacionTardanza(estudiante, curso, mes, anio, total, fechas, numeroLabel, numero) {
    if (!CONFIG.urlCitaciones) return;
    // Deducir año de las fechas si no vino
    if (!anio) {
        const yrs = (fechas || []).map(x => { const m = String(x).match(/^(\d{4})/); return m ? m[1] : null; }).filter(Boolean);
        anio = yrs.length ? yrs[0] : String(new Date().getFullYear());
    }
    // Deducir curso si no vino
    if (!curso) {
        const est = (datosContactos || []).concat(datosEstudiantes || []).find(e =>
            normalizarNombreCmp(e['Nombre Estudiante'] || e['Nombre Completo'] || e.nombre || '') === normalizarNombreCmp(estudiante));
        curso = est ? (est['Curso'] || est.curso || '') : '';
    }
    const hoy = new Date().toLocaleDateString('es-DO');
    // Cada vez que se cita queda constancia (una citación por envío). Solo se
    // evita el doble clic accidental del MISMO DÍA para el mismo estudiante/mes.
    const yaHoy = (datosCitaciones || []).some(c =>
        normalizarNombreCmp(c['Estudiante'] || '') === normalizarNombreCmp(estudiante) &&
        String(c['Motivo'] || '').toLowerCase().includes('tardanza') &&
        String(c['Fecha de citación'] || '') === hoy &&
        _citacionCoincideMesAnio(c, mes, anio));
    if (yaHoy) {
        if (typeof mostrarNotificacionToast === 'function') mostrarNotificacionToast('ℹ️ Ya registraste hoy una citación para ' + estudiante + '.');
        return;
    }
    const dias = (fechas || []).filter(Boolean).map(f => { const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}` : String(f); }).join(', ');
    const obs = `Citación automática por ${total} tardanzas en ${mes} ${anio}` + (dias ? ` (días ${dias})` : '') + `. Enviado por WhatsApp a: ${numeroLabel || 'contacto'}.`;
    const registro = {
        'Año Escolar': (typeof ANIO_ACTIVO !== 'undefined' ? ANIO_ACTIVO : ''),
        'Estudiante': estudiante,
        'Curso': curso,
        'Motivo': 'Tardanzas frecuentes',
        'Fecha de citación': hoy,
        'Medio': 'WhatsApp',
        'Fecha de la cita': hoy,
        'Asistencia': 'Pendiente',
        'Excusa': '',
        'Acuerdos': '',
        'Cumplimiento': 'Sin revisar',
        'Observaciones': obs,
        'Registrado por': 'Sistema (Tardanzas)',
        // Campos de enlace (se guardan si existen esas columnas en la hoja)
        'Mes Tardanza': mes,
        'Año Tardanza': String(anio),
        'Cantidad': String(total),
        'Número Enviado': (numeroLabel || '') + (numero ? ` (${numero})` : ''),
        'Origen': 'Tardanzas'
    };
    try {
        await enviarGoogleSheets(CONFIG.urlCitaciones, registro, 'agregar');
        datosCitaciones.push(registro);
        if (typeof mostrarNotificacionToast === 'function') mostrarNotificacionToast('📄 Citación registrada automáticamente.');
        if (document.getElementById('bodyTardanzas')) cargarTablaTardanzas();
    } catch (e) {
        console.error('No se pudo crear la citación automática:', e);
    }
}

function cargarTablaTardanzas() {
    _asegurarCitacionesParaTardanzas();
    const tbody = document.getElementById('bodyTardanzas');
    if (datosTardanzas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay tardanzas</td></tr>';
        return;
    }
    
    const agrupado = {};
    datosTardanzas.forEach(t => {
        const estudiante = t['Nombre Estudiante'] || t.estudiante || '';
        const mes = t['Mes'] || t.mes || '';
        const año = t['Año'] || t.año || '';
        const curso = t['Curso'] || t.curso || '';
        const fecha = t['Fecha'] || t.fecha || '';
        
        const key = `${estudiante}-${mes}-${año}`;
        if (!agrupado[key]) {
            agrupado[key] = {estudiante, curso, mes, año, fechas: [], total: 0};
        }
        agrupado[key].fechas.push(fecha);
        agrupado[key].total++;
    });
    
    // Aplicar filtro de cantidad de tardanzas
    const filtroTardanzas = document.querySelector('input[name="filtroTardanzas"]:checked')?.value || 'todas';

    // Para "mas10": vista consolidada — una fila por estudiante con total acumulado
    if (filtroTardanzas === 'mas10') {
        const acumulado = {};
        Object.values(agrupado).forEach(g => {
            if (!acumulado[g.estudiante]) {
                acumulado[g.estudiante] = { estudiante: g.estudiante, curso: g.curso, total: 0 };
            }
            acumulado[g.estudiante].total += g.total;
        });
        const conMas10 = Object.values(acumulado).filter(e => e.total > 12)
            .sort((a, b) => b.total - a.total);

        if (conMas10.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay estudiantes con más de 12 tardanzas acumuladas</td></tr>';
            return;
        }
        tbody.innerHTML = conMas10.map((e, idx) => {
            const esSexto = ['6toA','6toB','6toC'].includes(e.curso);
            return `
            <tr style="background-color:#f8d7da;">
                <td style="color:#999;font-size:0.85em;">${idx + 1}</td>
                <td>
                    <strong>🔴 ${e.estudiante}</strong>
                    ${esSexto ? '<span style="margin-left:8px;background:#6b7280;color:white;padding:2px 8px;border-radius:10px;font-size:0.78em;font-weight:600;">No aplica</span>' : ''}
                </td>
                <td>${e.curso}</td>
                <td colspan="2">
                    <span style="background:#dc2626;color:white;padding:3px 10px;border-radius:12px;font-weight:700;font-size:0.95em;">
                        ${e.total} tardanzas acumuladas
                    </span>
                </td>
                <td><span style="color:#999;">—</span></td>
                <td><span style="color:#999;font-size:0.85em;">-</span></td>
            </tr>`;
        }).join('');
        return;
    }

    let gruposFiltrados = Object.values(agrupado).filter(g => {
        if (filtroTardanzas === '3') return g.total === 3;
        if (filtroTardanzas === 'mas3') return g.total > 3;
        return true;
    });

    if (gruposFiltrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay estudiantes con el criterio seleccionado</td></tr>';
        return;
    }
    
    tbody.innerHTML = gruposFiltrados.map((g, idx) => {
        const fechaUltima = g.fechas[g.fechas.length-1] ? new Date(g.fechas[g.fechas.length-1]).toLocaleDateString('es-DO') : '-';
        let colorFondo = '';
        let icono = '';
        let botonCircular = '';
        
        if (g.total === 3) {
            colorFondo = 'style="background-color:#fff3cd;"'; // Amarillo
            icono = '⚠️';
            botonCircular = `
                <button class="btn btn-generar-circular" data-estudiante="${g.estudiante}" data-curso="${g.curso}" data-total="${g.total}" data-mes="${g.mes}" data-año="${g.año}" style="background:#f59e0b;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;margin-right:5px;">📄 Circular</button>
                <button class="btn btn-whatsapp-tardanza" data-estudiante="${g.estudiante}" data-total="${g.total}" data-mes="${g.mes}" data-curso="${g.curso}" data-año="${g.año}" data-fechas="${(g.fechas || []).join('|')}" style="background:#25D366;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;">💬 WhatsApp</button>
            `;
        } else if (g.total > 3) {
            colorFondo = 'style="background-color:#f8d7da;"'; // Rojo claro
            icono = '🚨';
            botonCircular = `
                <button class="btn btn-generar-circular" data-estudiante="${g.estudiante}" data-curso="${g.curso}" data-total="${g.total}" data-mes="${g.mes}" data-año="${g.año}" style="background:#dc2626;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;margin-right:5px;">⚠️ Circular</button>
                <button class="btn btn-whatsapp-tardanza" data-estudiante="${g.estudiante}" data-total="${g.total}" data-mes="${g.mes}" data-curso="${g.curso}" data-año="${g.año}" data-fechas="${(g.fechas || []).join('|')}" style="background:#25D366;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;">💬 WhatsApp</button>
            `;
        } else {
            botonCircular = '<span style="color:#999;font-size:0.85em;">-</span>';
        }
        
        return `
        <tr ${colorFondo} onclick="mostrarResumenTardanzas('${g.estudiante}', '${g.curso}', '${g.mes}', '${g.año}', ${g.total})" style="cursor:pointer;">
            <td>${fechaUltima}</td>
            <td><strong>${icono} ${g.estudiante}</strong></td>
            <td>${g.curso}</td>
            <td>${g.mes} ${g.año}</td>
            <td><strong>${g.total}</strong></td>
            <td style="vertical-align:middle;" onclick="event.stopPropagation();">${_celdaCitacionTardanza(g.estudiante, g.mes, g.año, g.total)}</td>
            <td style="vertical-align:middle;white-space:nowrap;" onclick="event.stopPropagation();">${botonCircular}</td>
        </tr>
        `;
    }).join('');
    
    // Agregar event listeners a los botones de circular
    setTimeout(() => {
        document.querySelectorAll('.btn-generar-circular').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const estudiante = this.dataset.estudiante;
                const curso = this.dataset.curso;
                const total = this.dataset.total;
                const mes = this.dataset.mes;
                const año = this.dataset.año;
                generarCircular(estudiante, curso, total, mes, año);
            });
        });
        
        // Event listeners para botones de WhatsApp
        document.querySelectorAll('.btn-whatsapp-tardanza').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const estudiante = this.dataset.estudiante;
                const total = this.dataset.total;
                const mes = this.dataset.mes;
                const curso = this.dataset.curso || '';
                const anio = this.dataset.año || '';
                const fechas = (this.dataset.fechas || '').split('|').filter(Boolean);
                enviarWhatsAppTardanzas(estudiante, total, mes, fechas, curso, anio);
            });
        });
    }, 100);
}

function buscarTardanzas() {
    const buscar = document.getElementById('buscarTard').value.toLowerCase().trim();
    const cursoFiltro = document.getElementById('filtrarCursoTard').value;
    const mesFiltro = document.getElementById('filtrarMesTard').value.toLowerCase(); // ← NORMALIZAR A MINÚSCULAS
    
    // DIAGNÓSTICO: Ver qué meses hay en los datos
    const mesesEnDatos = [...new Set(datosTardanzas.map(t => t['Mes'] || t.mes || 'SIN_MES'))];
    console.log('📅 Meses disponibles en los datos:', mesesEnDatos);
    console.log('🔍 Filtros aplicados:', { buscar, cursoFiltro, mesFiltro });
    
    const filtrados = datosTardanzas.filter(t => {
        const estudiante = (t['Nombre Estudiante'] || t.estudiante || '').toLowerCase();
        const cursoT = t['Curso'] || t.curso || '';
        const mesT = (t['Mes'] || t.mes || '').toLowerCase(); // ← NORMALIZAR A MINÚSCULAS
        
        // DIAGNÓSTICO: Ver un ejemplo de comparación
        if (mesFiltro && datosTardanzas.indexOf(t) === 0) {
            console.log('🔎 Ejemplo de comparación:', { mesFiltro, mesT, coincide: mesT === mesFiltro });
        }
        
        const matchNombre = !buscar || estudiante.includes(buscar);
        const matchCurso = !cursoFiltro || cursoT === cursoFiltro;
        const matchMes = !mesFiltro || mesT === mesFiltro;
        
        return matchNombre && matchCurso && matchMes;
    });
    
    console.log(`📊 Tardanzas filtradas: ${filtrados.length} de ${datosTardanzas.length}`);
    
    const tbody = document.getElementById('bodyTardanzas');
    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:40px;color:#999;">No se encontraron resultados</td></tr>';
        return;
    }
    
    // Agrupar por estudiante-mes-año
    const agrupado = {};
    filtrados.forEach(t => {
        const estudiante = t['Nombre Estudiante'] || t.estudiante || '';
        const mesData = t['Mes'] || t.mes || '';
        const añoData = t['Año'] || t.año || '';
        const cursoData = t['Curso'] || t.curso || '';
        const fecha = t['Fecha'] || t.fecha || '';
        
        const key = `${estudiante}-${mesData}-${añoData}`;
        if (!agrupado[key]) {
            agrupado[key] = {estudiante, curso: cursoData, mes: mesData, año: añoData, fechas: [], total: 0};
        }
        agrupado[key].fechas.push(fecha);
        agrupado[key].total++;
    });
    
    console.log(`📦 Grupos creados: ${Object.keys(agrupado).length}`);
    
    // Aplicar filtro de cantidad de tardanzas
    const filtroTardanzas = document.querySelector('input[name="filtroTardanzas"]:checked')?.value || 'todas';

    // Para "mas10": vista consolidada — una fila por estudiante con total acumulado
    if (filtroTardanzas === 'mas10') {
        const acumulado = {};
        Object.values(agrupado).forEach(g => {
            if (!acumulado[g.estudiante]) {
                acumulado[g.estudiante] = { estudiante: g.estudiante, curso: g.curso, total: 0 };
            }
            acumulado[g.estudiante].total += g.total;
        });
        const conMas10 = Object.values(acumulado).filter(e => e.total > 12)
            .sort((a, b) => b.total - a.total);

        if (conMas10.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay estudiantes con más de 12 tardanzas acumuladas</td></tr>';
            return;
        }
        tbody.innerHTML = conMas10.map((e, idx) => {
            const esSexto = ['6toA','6toB','6toC'].includes(e.curso);
            return `
            <tr style="background-color:#f8d7da;">
                <td style="color:#999;font-size:0.85em;">${idx + 1}</td>
                <td>
                    <strong>🔴 ${e.estudiante}</strong>
                    ${esSexto ? '<span style="margin-left:8px;background:#6b7280;color:white;padding:2px 8px;border-radius:10px;font-size:0.78em;font-weight:600;">No aplica</span>' : ''}
                </td>
                <td>${e.curso}</td>
                <td colspan="2">
                    <span style="background:#dc2626;color:white;padding:3px 10px;border-radius:12px;font-weight:700;font-size:0.95em;">
                        ${e.total} tardanzas acumuladas
                    </span>
                </td>
                <td><span style="color:#999;">—</span></td>
                <td><span style="color:#999;font-size:0.85em;">-</span></td>
            </tr>`;
        }).join('');
        return;
    }

    let gruposFiltrados = Object.values(agrupado).filter(g => {
        if (filtroTardanzas === '3') return g.total === 3;
        if (filtroTardanzas === 'mas3') return g.total > 3;
        return true;
    });

    console.log(`✅ Grupos finales a mostrar: ${gruposFiltrados.length}`);
    
    if (gruposFiltrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay estudiantes con el criterio seleccionado</td></tr>';
        return;
    }
    
    // Construir filas normales
    const filasHTML = gruposFiltrados.map(g => {
        const fechaUltima = g.fechas[g.fechas.length-1] ? new Date(g.fechas[g.fechas.length-1]).toLocaleDateString('es-DO') : '-';
        let colorFondo = '';
        let icono = '';
        let botonCircular = '';
        
        if (g.total === 3) {
            colorFondo = 'style="background-color:#fff3cd;"'; // Amarillo
            icono = '⚠️';
            botonCircular = `
                <button class="btn btn-generar-circular" data-estudiante="${g.estudiante}" data-curso="${g.curso}" data-total="${g.total}" data-mes="${g.mes}" data-año="${g.año}" style="background:#f59e0b;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;margin-right:5px;">📄 Circular</button>
                <button class="btn btn-whatsapp-tardanza" data-estudiante="${g.estudiante}" data-total="${g.total}" data-mes="${g.mes}" data-curso="${g.curso}" data-año="${g.año}" data-fechas="${(g.fechas || []).join('|')}" style="background:#25D366;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;">💬 WhatsApp</button>
            `;
        } else if (g.total > 3) {
            colorFondo = 'style="background-color:#f8d7da;"'; // Rojo claro
            icono = '🚨';
            botonCircular = `
                <button class="btn btn-generar-circular" data-estudiante="${g.estudiante}" data-curso="${g.curso}" data-total="${g.total}" data-mes="${g.mes}" data-año="${g.año}" style="background:#dc2626;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;margin-right:5px;">⚠️ Circular</button>
                <button class="btn btn-whatsapp-tardanza" data-estudiante="${g.estudiante}" data-total="${g.total}" data-mes="${g.mes}" data-curso="${g.curso}" data-año="${g.año}" data-fechas="${(g.fechas || []).join('|')}" style="background:#25D366;color:white;padding:5px 10px;font-size:0.85em;border-radius:6px;">💬 WhatsApp</button>
            `;
        } else {
            botonCircular = '<span style="color:#999;font-size:0.85em;">-</span>';
        }
        
        return `
        <tr ${colorFondo} onclick="mostrarResumenTardanzas('${g.estudiante}', '${g.curso}', '${g.mes}', '${g.año}', ${g.total})" style="cursor:pointer;">
            <td>${fechaUltima}</td>
            <td><strong>${icono} ${g.estudiante}</strong></td>
            <td>${g.curso}</td>
            <td>${g.mes} ${g.año}</td>
            <td><strong>${g.total}</strong></td>
            <td style="vertical-align:middle;" onclick="event.stopPropagation();">${_celdaCitacionTardanza(g.estudiante, g.mes, g.año, g.total)}</td>
            <td style="vertical-align:middle;white-space:nowrap;" onclick="event.stopPropagation();">${botonCircular}</td>
        </tr>
    `;
    }).join('');

    // Fila de total acumulado (solo si se buscó un estudiante específico)
    const buscarVal = document.getElementById('buscarTard').value.trim();
    let filaTotal = '';
    if (buscarVal && gruposFiltrados.length > 0) {
        const totalAcumulado = gruposFiltrados.reduce((sum, g) => sum + g.total, 0);
        const nombreEstudiante = gruposFiltrados[0].estudiante;
        filaTotal = `
        <tr style="background-color:#1e3a5f;color:white;">
            <td colspan="4" style="text-align:right;font-weight:700;padding:10px 14px;font-size:0.95em;">
                📊 Total acumulado de tardanzas — ${nombreEstudiante}
            </td>
            <td style="font-weight:700;font-size:1.1em;padding:10px 14px;">${totalAcumulado}</td>
            <td></td>
        </tr>`;
    }

    tbody.innerHTML = filasHTML + filaTotal;
    
    // Agregar event listeners a los botones de circular
    setTimeout(() => {
        document.querySelectorAll('.btn-generar-circular').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const estudiante = this.dataset.estudiante;
                const curso = this.dataset.curso;
                const total = this.dataset.total;
                const mes = this.dataset.mes;
                const año = this.dataset.año;
                generarCircular(estudiante, curso, total, mes, año);
            });
        });
        
        // Event listeners para botones de WhatsApp
        document.querySelectorAll('.btn-whatsapp-tardanza').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const estudiante = this.dataset.estudiante;
                const total = this.dataset.total;
                const mes = this.dataset.mes;
                const curso = this.dataset.curso || '';
                const anio = this.dataset.año || '';
                const fechas = (this.dataset.fechas || '').split('|').filter(Boolean);
                enviarWhatsAppTardanzas(estudiante, total, mes, fechas, curso, anio);
            });
        });
    }, 100);
}

function aplicarFiltroTardanzas() {
    // Re-ejecutar la búsqueda con el nuevo filtro
    buscarTardanzas();
}


// Nueva función para mostrar resumen al hacer clic
function mostrarResumenTardanzas(estudiante, curso, mes, año, total) {
    const resumen = document.getElementById('contadorTardanzas');
    if (!resumen) return;
    
    resumen.style.display = 'block';
    document.getElementById('estNombre').textContent = estudiante;
    document.getElementById('totalMes').textContent = total;
    
    if (total >= 3) {
        const accion = total === 3 ? 'Citar padres por escrito' : 'Llamar y citar padres';
        document.getElementById('accionReq').textContent = accion;
        
        const btnCircular = document.getElementById('btnCircular');
        btnCircular.style.display = 'inline-block';
        btnCircular.dataset.estudiante = estudiante;
        btnCircular.dataset.curso = curso;
        btnCircular.dataset.mes = mes;
        btnCircular.dataset.año = año;
        btnCircular.dataset.total = total;
    } else {
        document.getElementById('accionReq').textContent = 'Sin acción requerida';
        document.getElementById('btnCircular').style.display = 'none';
    }
}

function exportarTardanzas() {
    if (datosTardanzas.length === 0) return alert('No hay datos');
    const ws = XLSX.utils.json_to_sheet(datosTardanzas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Tardanzas");
    XLSX.writeFile(wb, `Tardanzas_${new Date().toISOString().split('T')[0]}.xlsx`);
}

function generarCircular(estudianteParam, cursoParam, totalParam, mesParam, añoParam) {
    let estudiante, curso, mes, año, total;
    
    // Si se pasan parámetros, usar esos (llamada desde tabla)
    if (estudianteParam) {
        estudiante = estudianteParam;
        curso = cursoParam;
        total = totalParam || '3';
        mes = mesParam;
        año = añoParam;
    } else {
        // Si no, leer del botón (llamada desde resumen)
        const btn = document.getElementById('btnCircular');
        estudiante = btn.dataset.estudiante;
        curso = btn.dataset.curso;
        mes = btn.dataset.mes;
        año = btn.dataset.año;
        total = btn.dataset.total || '3';
    }
    
    // Filtrar tardanzas del estudiante en ese mes
    const tardanzasMes = datosTardanzas.filter(t => {
        const est = t['Nombre Estudiante'] || t.estudiante || '';
        const mesT = t['Mes'] || t.mes || '';
        const añoT = t['Año'] || t.año || '';
        return est === estudiante && mesT === mes && añoT == año;
    });
    
    if (tardanzasMes.length === 0) {
        alert('No se encontraron tardanzas para este estudiante en ese mes');
        return;
    }
    
    // Crear PDF
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Agregar encabezado profesional
    let yPos = agregarEncabezadoCENSA(doc, 'Comunicación - Citación a Padres');
    
    // Información del estudiante
    yPos += 5;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(`Fecha: `, 20, yPos);
    doc.setFont('helvetica', 'normal');
    doc.text(new Date().toLocaleDateString('es-DO'), 40, yPos);
    
    yPos += 7;
    doc.setFont('helvetica', 'bold');
    doc.text(`Estudiante: `, 20, yPos);
    doc.setFont('helvetica', 'normal');
    doc.text(estudiante, 47, yPos);
    
    yPos += 7;
    doc.setFont('helvetica', 'bold');
    doc.text(`Curso: `, 20, yPos);
    doc.setFont('helvetica', 'normal');
    doc.text(curso, 37, yPos);
    
    // Saludo
    yPos += 12;
    doc.setFont('helvetica', 'normal');
    doc.text('Saludos cordiales estimado Padre/Madre/Tutor,', 20, yPos);
    
    // Cuerpo del mensaje
    yPos += 10;
    const mensaje = `Le estamos enviando esta comunicación porque su hijo/a ha llegado tarde al centro en ${tardanzasMes.length} ocasiones durante el mes de ${mes} ${año}. Según el reglamento del centro, cuando un estudiante acumula 3 o más tardanzas en un mes, los padres o tutores deben ser citados para firmar acuerdos y compromisos.`;
    
    const lineasMensaje = doc.splitTextToSize(mensaje, 170);
    doc.text(lineasMensaje, 20, yPos);
    yPos += lineasMensaje.length * 6 + 10;
    
    // Texto del Manual de Convivencia
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Lo que establece el Manual de Convivencia de las Hijas de María Auxiliadora FMA', 20, yPos);
    doc.text('sobre las tardanzas en el artículo 38:', 20, yPos + 5);
    yPos += 12;
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const textoManual = `1. Los estudiantes que acumulen tres tardanzas en un mes: Cuando el estudiante llegue después de las 7:45 deberá permanecer en la recepción hasta que culmine el acto cívico, luego se dirigen a un espacio donde se registre la tardanza y se realiza el acto cívico, se canta el himno nacional, se realiza la oración y reciben las orientaciones del día, después se dirigen al aula en la segunda hora de clases, quedando ausente en la primera hora.

Cuando acumule tres tardanzas en un mes, se citará a los padres, haciendo acuerdos y compromisos, puntualizando que la reincidencia de la tardanza se evaluará al final del año escolar para tomar las medidas necesarias y considerar la reinscripción del estudiante en el siguiente año.

Nota: Todo este proceso deberá ser escrito y firmado por ambas partes para tener todas las evidencias registradas.`;
    
    const lineasManual = doc.splitTextToSize(textoManual, 170);
    doc.text(lineasManual, 20, yPos);
    yPos += lineasManual.length * 4 + 10;
    
    // Solicitud de cita
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    const textoCita = 'Por tal razón, le solicitamos cordialmente que se presente al centro este __________ a las __________ para tener un diálogo al respecto.';
    const lineasCita = doc.splitTextToSize(textoCita, 170);
    doc.text(lineasCita, 20, yPos);
    yPos += lineasCita.length * 5 + 10;
    
    // Título de tabla
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Registro de Tardanzas del Mes:', 20, yPos);
    yPos += 5;
    
    // Tabla de tardanzas
    const tablaTardanzas = tardanzasMes.map(t => {
        const fecha = t['Fecha'] || t.fecha || '';
        return [fecha ? new Date(fecha).toLocaleDateString('es-DO') : '-'];
    });
    
    doc.autoTable({
        startY: yPos,
        head: [['Fecha de Tardanza']],
        body: tablaTardanzas,
        theme: 'grid',
        headStyles: { 
            fillColor: [30, 58, 138], // Azul institucional
            textColor: [255, 255, 255],
            fontSize: 10,
            fontStyle: 'bold'
        },
        styles: { 
            fontSize: 9,
            halign: 'center'
        },
        margin: { left: 20, right: 20 }
    });
    
    // Nota importante
    yPos = doc.lastAutoTable.finalY + 10;
    doc.setTextColor(220, 53, 69); // Rojo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    const nota = 'NOTA: Favor devolver esta comunicación firmada';
    doc.text(nota, 105, yPos, { align: 'center' });
    
    // Espacios para firmas
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    
    yPos += 25;
    
    // Firma izquierda - Encargada UGC
    doc.line(20, yPos, 90, yPos);
    doc.text('Encargada de Gestión de la Convivencia', 55, yPos + 5, { align: 'center' });
    
    // Firma derecha - Padre/Madre/Tutor
    doc.line(120, yPos, 190, yPos);
    doc.text('Padre/Madre/Tutor del Estudiante', 155, yPos + 5, { align: 'center' });
    
    // Pie de página con fecha de generación
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generado el ${new Date().toLocaleString('es-DO')}`, 105, 285, { align: 'center' });
    
    // Guardar PDF
    doc.save(`Circular_${estudiante.replace(/ /g, '_')}_${mes}_${año}.pdf`);
}

// ==========================================
// ENVIAR WHATSAPP POR TARDANZAS
// ==========================================
function enviarWhatsAppTardanzas(estudiante, total, mes, fechas, curso, anio) {
    // Buscar el contacto del estudiante en datosContactos
    const contactoEstudiante = datosContactos.find(c => {
        return normalizarNombreCmp(c['Nombre Estudiante'] || c.estudiante || '') === normalizarNombreCmp(estudiante);
    });
    
    if (!contactoEstudiante) {
        alert(`⚠️ No se encontró contacto registrado para ${estudiante}.\n\nPor favor, registre primero el contacto del padre/madre en el módulo de Contactos.`);
        return;
    }
    
    // Obtener números de teléfono
    const telPadre = contactoEstudiante['Contacto Padre'] || contactoEstudiante.contactoPadre || '';
    const telMadre = contactoEstudiante['Contacto Madre'] || contactoEstudiante.contactoMadre || '';
    const telEmergencia = contactoEstudiante['Contacto Emergencia'] || contactoEstudiante.contactoEmergencia || '';
    
    // Verificar que haya al menos un número
    if (!telPadre && !telMadre && !telEmergencia) {
        alert(`⚠️ ${estudiante} no tiene números de contacto registrados.\n\nPor favor, actualice la información en el módulo de Contactos.`);
        return;
    }
    
    // Armar el listado de días en que el estudiante llegó tarde (si se recibieron)
    let bloqueFechas = '';
    if (Array.isArray(fechas) && fechas.length > 0) {
        // Clave de orden y formato dd/mm/aaaa tolerantes al formato (sin desfase de zona horaria)
        const keyOf = (f) => { const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? (m[1] + m[2] + m[3]) : String(f); };
        const fmt = (f) => {
            const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (m) return `${m[3]}/${m[2]}/${m[1]}`;
            const d = new Date(f);
            return isNaN(d) ? String(f) : (String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear());
        };
        const orden = fechas.filter(Boolean).slice().sort((a, b) => { const ka = keyOf(a), kb = keyOf(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });
        if (orden.length > 0) {
            const listado = orden.map((f, i) => `${i + 1}. ${fmt(f)}`).join('\n');
            bloqueFechas = 'Los días en que llegó tarde fueron:\n' + listado + '\n\n';
        }
    }

    // Crear mensaje personalizado
    const mensajeTardanzas = 'Saludos cordiales estimado padre/madre de familia:\n\n' +
        'Le informamos que su hijo/a *' + estudiante + '* ha acumulado *' + total + ' tardanzas* durante el mes de *' + mes + '*, lo cual excede el límite permitido.\n\n' +
        bloqueFechas +
        'Según el reglamento del centro, cuando un estudiante acumula 3 o más tardanzas en un mes, los padres o tutores deben ser citados para firmar acuerdos y compromisos.\n\n' +
        'Por este motivo le solicitamos su presencia en el centro el día __________ de ___________ a las __________, para dialogar sobre esta situación.\n\n' +
        'Favor confirmar su asistencia por esta misma vía.\n\n' +
        'Tania Paulino-Unidad de Gestión de Convivencia\n' +
        'CENSA';
    
    // Mostrar modal de selección de número
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.display = 'block';
    
    // Crear botones según números disponibles
    let botonesHTML = '';
    if (telPadre) {
        botonesHTML += '<button class="btn btn-primary btn-whatsapp-numero" data-numero="' + telPadre + '" data-label="Padre" style="background:#25D366;color:white;padding:12px 20px;font-size:1em;margin-bottom:10px;width:100%;border:none;border-radius:8px;cursor:pointer;transition:background 0.3s;">📱 Padre: ' + telPadre + '</button>';
    }
    if (telMadre) {
        botonesHTML += '<button class="btn btn-primary btn-whatsapp-numero" data-numero="' + telMadre + '" data-label="Madre" style="background:#25D366;color:white;padding:12px 20px;font-size:1em;margin-bottom:10px;width:100%;border:none;border-radius:8px;cursor:pointer;transition:background 0.3s;">📱 Madre: ' + telMadre + '</button>';
    }
    if (telEmergencia) {
        botonesHTML += '<button class="btn btn-primary btn-whatsapp-numero" data-numero="' + telEmergencia + '" data-label="Emergencia" style="background:#25D366;color:white;padding:12px 20px;font-size:1em;margin-bottom:10px;width:100%;border:none;border-radius:8px;cursor:pointer;transition:background 0.3s;">📱 Emergencia: ' + telEmergencia + '</button>';
    }
    
    modal.innerHTML = 
        '<div class="modal-content" style="max-width:500px;padding:30px;border-radius:12px;">' +
            '<span class="close" onclick="this.parentElement.parentElement.remove()" style="font-size:28px;font-weight:bold;color:#999;cursor:pointer;position:absolute;top:15px;right:20px;">&times;</span>' +
            '<h2 style="color:#25D366;margin-bottom:25px;margin-top:0;font-size:1.5em;">💬 Enviar WhatsApp</h2>' +
            '<div style="background:#f8f9fa;padding:15px;border-radius:8px;margin-bottom:20px;">' +
                '<p style="margin:5px 0;"><strong>Estudiante:</strong> ' + estudiante + '</p>' +
                '<p style="margin:5px 0;"><strong>Tardanzas:</strong> ' + total + ' en ' + mes + '</p>' +
            '</div>' +
            '<p style="margin-bottom:15px;font-weight:600;color:#333;">Seleccione el número al que desea enviar:</p>' +
            '<div style="margin-bottom:20px;">' +
                botonesHTML +
            '</div>' +
            '<button class="btn" onclick="this.closest(\'.modal\').remove()" style="width:100%;padding:12px;background:#000000;color:white;border:none;border-radius:8px;cursor:pointer;font-size:1em;">Cancelar</button>' +
        '</div>';
    
    document.body.appendChild(modal);
    
    // Agregar event listeners a los botones de WhatsApp
    document.querySelectorAll('.btn-whatsapp-numero').forEach(function(btn) {
        btn.addEventListener('click', function() {
            const numero = this.dataset.numero;
            const label = this.dataset.label || '';
            abrirWhatsApp(numero, mensajeTardanzas);
            modal.remove();
            // Crear la citación automáticamente (solo desde el módulo de Tardanzas)
            _registrarCitacionTardanza(estudiante, curso, mes, anio, total, fechas, label, numero);
        });
        
        // Efecto hover
        btn.addEventListener('mouseenter', function() {
            this.style.background = '#128C7E';
        });
        btn.addEventListener('mouseleave', function() {
            this.style.background = '#25D366';
        });
    });
}

function abrirWhatsApp(numero, mensaje) {
    // Limpiar el número (quitar espacios, guiones, paréntesis)
    const numeroLimpio = numero.replace(/[\s\-\(\)]/g, '');
    
    // Codificar el mensaje para URL
    const mensajeCodificado = encodeURIComponent(mensaje);
    
    // Crear URL de WhatsApp
    // Si el número no tiene código de país, agregar +1 (República Dominicana usa +1)
    const numeroCompleto = numeroLimpio.startsWith('+') ? numeroLimpio : `+1${numeroLimpio}`;
    
    const urlWhatsApp = `https://wa.me/${numeroCompleto.replace('+', '')}?text=${mensajeCodificado}`;
    
    // Abrir WhatsApp en nueva pestaña
    window.open(urlWhatsApp, '_blank');
    
    console.log('✅ WhatsApp abierto para:', numeroCompleto);
}

function abrirWhatsAppContacto(nombreEstudiante, telPadre, telMadre, telEmergencia) {
    // Crear modal para seleccionar contacto y motivo
    const modalHTML = `
    <div id="modalWhatsAppContacto" class="modal" style="display:block;">
        <div class="modal-content" style="max-width:600px;">
            <div class="modal-header">
                <h2>💬 Enviar Mensaje WhatsApp</h2>
                <span class="close" onclick="cerrarModalWhatsAppContacto()">&times;</span>
            </div>
            <div class="modal-body">
                <p style="margin-bottom:20px;"><strong>Estudiante:</strong> ${nombreEstudiante}</p>
                
                <div class="form-group">
                    <label>Enviar a:</label>
                    <select id="selectDestinatario" class="form-control" style="width:100%;padding:10px;border:1px solid #ddd;border-radius:6px;">
                        ${telPadre !== '-' && telPadre ? `<option value="${telPadre}">📱 Padre - ${telPadre}</option>` : ''}
                        ${telMadre !== '-' && telMadre ? `<option value="${telMadre}">📱 Madre - ${telMadre}</option>` : ''}
                        ${telEmergencia !== '-' && telEmergencia ? `<option value="${telEmergencia}">🚨 Emergencia - ${telEmergencia}</option>` : ''}
                    </select>
                </div>
                
                <div class="form-group">
                    <label>Motivo del mensaje:</label>
                    <textarea id="motivoMensaje" 
                        rows="3" 
                        placeholder="Ej: ha acumulado 3 tardanzas este mes..."
                        style="width:100%;padding:10px;border:1px solid #ddd;border-radius:6px;resize:vertical;"></textarea>
                    <small style="color:#666;display:block;margin-top:5px;">
                        El mensaje se generará automáticamente con el formato institucional.
                    </small>
                </div>
                
                <div style="background:#f0f9ff;border-left:4px solid #3b82f6;padding:15px;border-radius:6px;margin:20px 0;">
                    <p style="margin:0;font-size:0.9em;color:#1e40af;">
                        <strong>Vista previa del mensaje:</strong>
                    </p>
                    <p id="vistaPreviaMensaje" style="margin-top:10px;font-size:0.85em;color:#334155;white-space:pre-line;"></p>
                </div>
                
                <div style="display:flex;gap:10px;margin-top:20px;">
                    <button class="btn btn-success" onclick="enviarMensajeWhatsAppContacto('${nombreEstudiante.replace(/'/g, "\\'")}')">
                        💬 Enviar por WhatsApp
                    </button>
                    <button class="btn btn-secondary" onclick="cerrarModalWhatsAppContacto()">
                        ✖ Cancelar
                    </button>
                </div>
            </div>
        </div>
    </div>`;
    
    // Agregar modal al DOM
    const modalContainer = document.createElement('div');
    modalContainer.innerHTML = modalHTML;
    document.body.appendChild(modalContainer);
    
    // Actualizar vista previa cuando cambie el motivo
    const motivoInput = document.getElementById('motivoMensaje');
    motivoInput.addEventListener('input', () => actualizarVistaPreviaMensaje(nombreEstudiante));
    
    // Mostrar vista previa inicial
    actualizarVistaPreviaMensaje(nombreEstudiante);
}

function actualizarVistaPreviaMensaje(nombreEstudiante) {
    const motivo = document.getElementById('motivoMensaje').value.trim();
    const vistaPrevia = document.getElementById('vistaPreviaMensaje');
    
    const mensaje = `Saludos cordiales estimado padre/madre de familia:

Le informamos que su hijo/a *${nombreEstudiante}* ${motivo || '[Escriba el motivo del mensaje]'}

Le pedimos de manera encarecida ajustarse a las normativas del centro, establecidas en el Manual de Convivencia, con el objetivo de seguir fortaleciendo el orden y la disciplina, proceso del cual ustedes son parte primordial dando seguimiento a su hijo/a.

Tania Paulino - Unidad de Gestión de Convivencia
CENSA`;
    
    vistaPrevia.textContent = mensaje;
}

function enviarMensajeWhatsAppContacto(nombreEstudiante) {
    const destinatario = document.getElementById('selectDestinatario').value;
    const motivo = document.getElementById('motivoMensaje').value.trim();
    
    if (!motivo) {
        alert('Por favor escriba el motivo del mensaje');
        return;
    }
    
    const mensaje = `Saludos cordiales estimado padre/madre de familia:

Le informamos que su hijo/a *${nombreEstudiante}* ${motivo}

Le pedimos de manera encarecida ajustarse a las normativas del centro, establecidas en el Manual de Convivencia, con el objetivo de seguir fortaleciendo el orden y la disciplina, proceso del cual ustedes son parte primordial dando seguimiento a su hijo/a.

Tania Paulino - Unidad de Gestión de Convivencia
CENSA`;
    
    // Cerrar modal
    cerrarModalWhatsAppContacto();
    
    // Abrir WhatsApp
    abrirWhatsApp(destinatario, mensaje);
}

function cerrarModalWhatsAppContacto() {
    const modal = document.getElementById('modalWhatsAppContacto');
    if (modal) {
        modal.closest('div').remove();
    }
}

// ============================================================
// ENVÍO ASISTIDO MASIVO POR WHATSAPP (Módulo Contactos)
// Abre WhatsApp con el mensaje listo para cada padre, uno por uno.
// ============================================================
let _envioMasivo = { lista: [], i: 0, mensaje: '', pref: 'auto' };
// Selección de estudiantes específicos (acumulable entre varios cursos).
// Clave: "curso|estudiante" → { estudiante, curso, c (contacto) }
let _envioSeleccion = {};
let _envioRefs = {};
function _escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Devuelve el curso de un contacto (campo propio o, si falta, buscándolo
// por nombre en la lista de estudiantes).
function _cursoDeContacto(c) {
    let curso = (c['Curso'] || c.curso || '').toString().trim();
    if (curso) return curso;
    const nom = normalizarNombreCmp(c['Nombre Estudiante'] || c.estudiante || '');
    const est = (typeof datosEstudiantes !== 'undefined' ? datosEstudiantes : []).find(e =>
        normalizarNombreCmp(e['Nombre Completo'] || e['Nombre Estudiante'] || e['Nombre'] || e.nombre || e.estudiante || '') === nom
    );
    return est ? (est['Curso'] || est.curso || '').toString().trim() : '';
}

// Elige el número del contacto según la preferencia (auto / madre / padre).
function _numeroDeContacto(c, pref) {
    const limpio = (v) => { v = (v || '').toString().trim(); return (v && v !== '-') ? v : ''; };
    const madre = limpio(c['Contacto Madre'] || c.telMadre);
    const padre = limpio(c['Contacto Padre'] || c.telPadre);
    const emer  = limpio(c['Contacto Emergencia'] || c.telEmergencia);
    if (pref === 'madre') {
        if (madre) return { num: madre, quien: 'Madre' };
        if (padre) return { num: padre, quien: 'Padre' };
        if (emer)  return { num: emer,  quien: 'Emergencia' };
    } else if (pref === 'padre') {
        if (padre) return { num: padre, quien: 'Padre' };
        if (madre) return { num: madre, quien: 'Madre' };
        if (emer)  return { num: emer,  quien: 'Emergencia' };
    } else { // auto: primer número disponible
        if (madre) return { num: madre, quien: 'Madre' };
        if (padre) return { num: padre, quien: 'Padre' };
        if (emer)  return { num: emer,  quien: 'Emergencia' };
    }
    return null;
}

// Arma la lista de destinatarios según curso ('Todos' o uno específico) y preferencia.
function _construirListaEnvio(curso, pref) {
    const lista = [];
    (typeof datosContactos !== 'undefined' ? datosContactos : []).forEach(c => {
        const est = (c['Nombre Estudiante'] || c.estudiante || '').toString().trim();
        if (!est) return;
        const cursoC = _cursoDeContacto(c);
        if (curso !== 'Todos' && cursoC !== curso) return;
        const n = _numeroDeContacto(c, pref);
        if (!n) return; // sin número válido: se omite
        lista.push({ estudiante: est, curso: cursoC, numero: n.num, quien: n.quien });
    });
    lista.sort((a, b) => (a.curso + '|' + a.estudiante).localeCompare(b.curso + '|' + b.estudiante));
    return lista;
}

// Modal de configuración del envío
function abrirEnvioMasivoContactos() {
    // Quitar modal previo si existe
    const prev = document.getElementById('modalEnvioMasivo');
    if (prev) prev.closest('div').remove();
    _envioSeleccion = {};
    _envioRefs = {};

    const opcionesCurso = ['<option value="Todos">Todos los cursos</option>']
        .concat((typeof CURSOS !== 'undefined' ? CURSOS : []).map(c => `<option value="${c}">${c}</option>`))
        .join('');

    const mensajeInicial =
`Saludos cordiales estimado padre/madre de familia:

[Escriba aquí el mensaje]

Tania Paulino - Unidad de Gestión de Convivencia
CENSA`;

    const html = `
    <div id="modalEnvioMasivo" class="modal" style="display:block;">
        <div class="modal-content" style="max-width:900px;">
            <div class="modal-header">
                <h2>📣 Envío asistido por WhatsApp</h2>
                <span class="close" onclick="cerrarEnvioMasivo()" style="cursor:pointer;">&times;</span>
            </div>
            <div class="modal-body" style="padding:20px;">
                <p style="margin:0 0 16px 0;color:#555;font-size:0.92em;">
                    Se abrirá WhatsApp con el mensaje ya escrito para cada padre, <strong>uno por uno</strong>.
                    Solo tienes que pulsar <strong>Enviar</strong> en WhatsApp y volver aquí para pasar al siguiente.
                </p>
                <div style="display:flex;gap:22px;flex-wrap:wrap;align-items:flex-start;">
                    <!-- COLUMNA IZQUIERDA: controles + mensaje -->
                    <div style="flex:1 1 320px;min-width:280px;">
                        <div style="margin-bottom:12px;">
                            <label style="font-weight:600;display:block;margin-bottom:5px;">Curso</label>
                            <select id="envioCurso" onchange="_onCambioCursoEnvio()" style="width:100%;padding:9px;border:1px solid #d1d5db;border-radius:6px;">
                                ${opcionesCurso}
                            </select>
                        </div>
                        <div style="margin-bottom:12px;">
                            <label style="font-weight:600;display:block;margin-bottom:5px;">Enviar al número de</label>
                            <select id="envioPref" onchange="_actualizarConteoEnvio()" style="width:100%;padding:9px;border:1px solid #d1d5db;border-radius:6px;">
                                <option value="auto">Primer número disponible</option>
                                <option value="madre">Madre</option>
                                <option value="padre">Padre</option>
                            </select>
                        </div>
                        <div style="margin-bottom:14px;">
                            <label style="font-weight:600;display:block;margin-bottom:5px;">Mensaje (editable)</label>
                            <textarea id="envioMensaje" rows="8" style="width:100%;padding:10px;border:1px solid #d1d5db;border-radius:6px;font-family:inherit;resize:vertical;">${mensajeInicial}</textarea>
                            <small style="color:#666;font-size:0.82em;display:block;margin-top:4px;">
                                Opcional: usa <code>{estudiante}</code> y <code>{curso}</code> y se reemplazarán automáticamente por los datos de cada estudiante.
                            </small>
                        </div>
                        <div id="envioConteo" style="background:#f0fdf4;border:1px solid #86efac;color:#166534;padding:10px 14px;border-radius:8px;font-size:0.9em;margin-bottom:16px;">
                            Calculando destinatarios...
                        </div>
                        <div style="display:flex;gap:10px;">
                            <button class="btn" onclick="iniciarEnvioMasivo()" style="flex:1;background:#128C7E;color:white;font-weight:600;padding:12px;">▶ Comenzar envío</button>
                            <button class="btn" onclick="cerrarEnvioMasivo()" style="background:#6b7280;color:white;padding:12px 18px;">Cancelar</button>
                        </div>
                    </div>
                    <!-- COLUMNA DERECHA: estudiantes del curso + seleccionados -->
                    <div style="flex:1 1 320px;min-width:280px;">
                        <div id="envioChecklistWrap" style="display:none;margin-bottom:12px;"></div>
                        <div id="envioSeleccionados" style="display:none;margin-bottom:14px;"></div>
                        <div id="envioLadoDerechoNota" style="color:#64748b;font-size:0.88em;padding:16px;border:1px dashed #cbd5e1;border-radius:8px;background:rgba(148,163,184,0.06);">
                            Elige un <strong>curso</strong> a la izquierda para ver y marcar sus estudiantes aquí. Puedes combinar estudiantes de varios cursos. Con <strong>"Todos los cursos"</strong> se envía a todos.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>`;

    const cont = document.createElement('div');
    cont.innerHTML = html;
    document.body.appendChild(cont);
    _actualizarConteoEnvio();
}

// Actualiza el contador de destinatarios en el modal de configuración
function _actualizarConteoEnvio() {
    const cursoEl = document.getElementById('envioCurso');
    const prefEl = document.getElementById('envioPref');
    const cont = document.getElementById('envioConteo');
    if (!cursoEl || !prefEl || !cont) return;
    let n, etiqueta;
    if (cursoEl.value === 'Todos') {
        n = _construirListaEnvio('Todos', prefEl.value).length;
        etiqueta = 'todos los cursos';
    } else {
        n = Object.keys(_envioSeleccion).length;
        etiqueta = 'los estudiantes seleccionados';
    }
    if (n === 0) {
        cont.style.background = '#fef2f2'; cont.style.borderColor = '#fca5a5'; cont.style.color = '#991b1b';
        cont.innerHTML = cursoEl.value === 'Todos'
            ? '⚠️ No hay contactos con número.'
            : '⚠️ Marca al menos un estudiante (o elige "Todos los cursos").';
    } else {
        cont.style.background = '#f0fdf4'; cont.style.borderColor = '#86efac'; cont.style.color = '#166534';
        cont.innerHTML = `✅ Se enviará a <strong>${n}</strong> contacto(s) de ${etiqueta}.`;
    }
}

// Devuelve los estudiantes de un curso que tienen al menos un número.
function _estudiantesDeCurso(curso) {
    const arr = [];
    (typeof datosContactos !== 'undefined' ? datosContactos : []).forEach(c => {
        const est = (c['Nombre Estudiante'] || c.estudiante || '').toString().trim();
        if (!est) return;
        if (_cursoDeContacto(c) !== curso) return;
        if (!_numeroDeContacto(c, 'auto')) return; // debe tener algún número
        arr.push({ estudiante: est, curso, c, key: curso + '|' + est });
    });
    arr.sort((a, b) => a.estudiante.localeCompare(b.estudiante));
    return arr;
}

// Al cambiar el curso: si es "Todos" oculta el checklist; si es un curso,
// muestra sus estudiantes con checkbox (acumulables entre cursos).
function _onCambioCursoEnvio() {
    const curso = document.getElementById('envioCurso').value;
    const wrap = document.getElementById('envioChecklistWrap');
    const nota = document.getElementById('envioLadoDerechoNota');
    if (!wrap) return;
    if (curso === 'Todos') {
        wrap.style.display = 'none';
        wrap.innerHTML = '';
        if (nota) nota.style.display = 'block';
        _actualizarConteoEnvio();
        return;
    }
    if (nota) nota.style.display = 'none';
    const lista = _estudiantesDeCurso(curso);
    lista.forEach(it => { _envioRefs[it.key] = it; });

    let html = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:0.9em;">👥 Estudiantes de ${curso} (${lista.length})</strong>
            <span>
                <button type="button" class="btn" onclick="_seleccionarTodosCurso(true)" style="padding:3px 9px;font-size:0.78em;background:#128C7E;color:#fff;">Marcar todos</button>
                <button type="button" class="btn" onclick="_seleccionarTodosCurso(false)" style="padding:3px 9px;font-size:0.78em;background:#6b7280;color:#fff;">Ninguno</button>
            </span>
        </div>`;
    if (lista.length === 0) {
        html += '<div style="color:#991b1b;font-size:0.85em;">No hay estudiantes con número en este curso.</div>';
    } else {
        html += '<div style="max-height:170px;overflow-y:auto;border:1px solid #d1d5db;border-radius:8px;padding:8px;">';
        lista.forEach(it => {
            const checked = _envioSeleccion[it.key] ? 'checked' : '';
            html += `<label style="display:flex;align-items:center;gap:8px;padding:4px 2px;cursor:pointer;">
                <input type="checkbox" ${checked} data-key="${_escAttr(it.key)}" style="width:16px;height:16px;cursor:pointer;">
                <span>${it.estudiante}</span>
            </label>`;
        });
        html += '</div>';
    }
    wrap.style.display = 'block';
    wrap.innerHTML = html;
    // Enlazar los checkbox (evita problemas con comillas en los nombres)
    wrap.querySelectorAll('input[type="checkbox"][data-key]').forEach(cb => {
        cb.addEventListener('change', () => _toggleEstudianteEnvio(cb.getAttribute('data-key')));
    });
    _actualizarConteoEnvio();
}

function _toggleEstudianteEnvio(key) {
    if (_envioSeleccion[key]) delete _envioSeleccion[key];
    else if (_envioRefs[key]) _envioSeleccion[key] = _envioRefs[key];
    _renderSeleccionChips();
    _actualizarConteoEnvio();
}

function _seleccionarTodosCurso(sel) {
    const wrap = document.getElementById('envioChecklistWrap');
    if (!wrap) return;
    wrap.querySelectorAll('input[type="checkbox"][data-key]').forEach(cb => {
        const key = cb.getAttribute('data-key');
        cb.checked = sel;
        if (sel) { if (_envioRefs[key]) _envioSeleccion[key] = _envioRefs[key]; }
        else { delete _envioSeleccion[key]; }
    });
    _renderSeleccionChips();
    _actualizarConteoEnvio();
}

function _renderSeleccionChips() {
    const wrap = document.getElementById('envioSeleccionados');
    if (!wrap) return;
    const keys = Object.keys(_envioSeleccion);
    if (keys.length === 0) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }
    let html = `<div style="font-weight:600;font-size:0.85em;margin-bottom:6px;">
            Seleccionados (${keys.length})
            <button type="button" class="btn" onclick="_vaciarSeleccionEnvio()" style="padding:2px 9px;font-size:0.75em;background:#6b7280;color:#fff;margin-left:8px;">Vaciar</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;max-height:110px;overflow-y:auto;">`;
    keys.forEach(k => {
        const it = _envioSeleccion[k];
        html += `<span style="background:#ecfdf5;border:1px solid #86efac;color:#166534;border-radius:999px;padding:3px 10px;font-size:0.82em;display:inline-flex;align-items:center;gap:6px;">
                ${it.estudiante} <small style="color:#64748b;">${it.curso}</small>
                <span data-remove="${_escAttr(k)}" style="cursor:pointer;font-weight:bold;color:#dc2626;">×</span>
            </span>`;
    });
    html += '</div>';
    wrap.style.display = 'block';
    wrap.innerHTML = html;
    wrap.querySelectorAll('span[data-remove]').forEach(x => {
        x.addEventListener('click', () => _quitarSeleccionEnvio(x.getAttribute('data-remove')));
    });
}

function _quitarSeleccionEnvio(key) {
    delete _envioSeleccion[key];
    // desmarcar el checkbox si está visible
    const wrap = document.getElementById('envioChecklistWrap');
    if (wrap) {
        const cb = wrap.querySelector('input[type="checkbox"][data-key="' + _escAttr(key) + '"]');
        if (cb) cb.checked = false;
    }
    _renderSeleccionChips();
    _actualizarConteoEnvio();
}

function _vaciarSeleccionEnvio() {
    _envioSeleccion = {};
    const wrap = document.getElementById('envioChecklistWrap');
    if (wrap) wrap.querySelectorAll('input[type="checkbox"][data-key]').forEach(cb => cb.checked = false);
    _renderSeleccionChips();
    _actualizarConteoEnvio();
}

// Inicia el envío: valida y pasa a la vista de envío secuencial
function iniciarEnvioMasivo() {
    const curso = document.getElementById('envioCurso').value;
    const pref = document.getElementById('envioPref').value;
    const mensaje = (document.getElementById('envioMensaje').value || '').trim();
    if (!mensaje) { alert('⚠️ Escriba el mensaje antes de comenzar.'); return; }
    let lista;
    if (curso === 'Todos') {
        lista = _construirListaEnvio('Todos', pref);
    } else {
        lista = Object.values(_envioSeleccion).map(it => {
            const n = _numeroDeContacto(it.c, pref);
            return n ? { estudiante: it.estudiante, curso: it.curso, numero: n.num, quien: n.quien } : null;
        }).filter(Boolean);
        lista.sort((a, b) => (a.curso + '|' + a.estudiante).localeCompare(b.curso + '|' + b.estudiante));
    }
    if (lista.length === 0) {
        alert(curso === 'Todos' ? '⚠️ No hay contactos con número.' : '⚠️ Marca al menos un estudiante o elige "Todos los cursos".');
        return;
    }
    _envioMasivo = { lista, i: 0, mensaje, pref };
    _mostrarPasoEnvio();
}

// Reemplaza marcadores {estudiante} y {curso} en el mensaje para un destinatario
function _mensajePersonalizado(item) {
    return _envioMasivo.mensaje
        .replace(/\{estudiante\}/gi, item.estudiante)
        .replace(/\{curso\}/gi, item.curso || '');
}

// Renderiza el paso actual del envío secuencial dentro del mismo modal
function _mostrarPasoEnvio() {
    const modal = document.getElementById('modalEnvioMasivo');
    if (!modal) return;
    const contenido = modal.querySelector('.modal-content');
    const total = _envioMasivo.lista.length;
    const i = _envioMasivo.i;

    if (i >= total) {
        contenido.innerHTML = `
            <div class="modal-header"><h2>✅ Envío finalizado</h2>
                <span class="close" onclick="cerrarEnvioMasivo()" style="cursor:pointer;">&times;</span>
            </div>
            <div class="modal-body" style="padding:30px;text-align:center;">
                <div style="font-size:3em;margin-bottom:10px;">🎉</div>
                <p style="font-size:1.1em;margin-bottom:20px;">Terminaste de recorrer los <strong>${total}</strong> contacto(s).</p>
                <button class="btn" onclick="cerrarEnvioMasivo()" style="background:#128C7E;color:white;padding:12px 24px;font-weight:600;">Cerrar</button>
            </div>`;
        return;
    }

    const item = _envioMasivo.lista[i];
    const msg = _mensajePersonalizado(item);
    const progreso = Math.round(((i) / total) * 100);

    contenido.innerHTML = `
        <div class="modal-header"><h2>📣 Enviando ${i + 1} de ${total}</h2>
            <span class="close" onclick="cerrarEnvioMasivo()" style="cursor:pointer;">&times;</span>
        </div>
        <div class="modal-body" style="padding:20px;">
            <div style="height:8px;background:#e5e7eb;border-radius:999px;overflow:hidden;margin-bottom:16px;">
                <div style="height:100%;width:${progreso}%;background:#128C7E;transition:width 0.3s;"></div>
            </div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-bottom:14px;">
                <p style="margin:0 0 4px 0;"><strong>Estudiante:</strong> ${item.estudiante}${item.curso ? ' <span style="color:#64748b;">(' + item.curso + ')</span>' : ''}</p>
                <p style="margin:0;"><strong>Enviar a:</strong> ${item.quien} — 📱 ${item.numero}</p>
            </div>
            <label style="font-weight:600;display:block;margin-bottom:5px;">Mensaje que se enviará:</label>
            <div style="background:#fff;border:1px solid #d1d5db;border-radius:8px;padding:12px;white-space:pre-wrap;font-size:0.9em;max-height:180px;overflow-y:auto;margin-bottom:16px;">${msg.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
            <button class="btn" onclick="_envioAbrirActual()" style="width:100%;background:#25D366;color:white;font-weight:600;padding:13px;margin-bottom:10px;">📱 Abrir WhatsApp y enviar</button>
            <div style="display:flex;gap:10px;">
                <button class="btn" onclick="_envioAvanzar()" style="flex:1;background:#128C7E;color:white;font-weight:600;padding:11px;">Siguiente ▶</button>
                <button class="btn" onclick="_envioAvanzar()" style="background:#f59e0b;color:white;padding:11px 16px;">Omitir ⏭</button>
            </div>
            <button class="btn" onclick="cerrarEnvioMasivo()" style="width:100%;background:transparent;color:#6b7280;padding:10px;margin-top:8px;border:1px solid #d1d5db;">Finalizar</button>
        </div>`;
}

// Abre WhatsApp para el destinatario actual
function _envioAbrirActual() {
    const item = _envioMasivo.lista[_envioMasivo.i];
    if (!item) return;
    abrirWhatsApp(item.numero, _mensajePersonalizado(item));
}

// Avanza al siguiente destinatario (sirve para "Siguiente" y "Omitir")
function _envioAvanzar() {
    _envioMasivo.i++;
    _mostrarPasoEnvio();
}

function cerrarEnvioMasivo() {
    const modal = document.getElementById('modalEnvioMasivo');
    if (modal) modal.closest('div').remove();
    _envioMasivo = { lista: [], i: 0, mensaje: '', pref: 'auto' };
    _envioSeleccion = {};
    _envioRefs = {};
}

// ==================
// MODAL CONTACTOS
// ==================
function crearModalContactos() {
    const html = `
<div id="modalContactos" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>📞 Contactos de Padres</h2>
            <span class="close" onclick="closeModal('modalContactos')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertContactos" style="display:none;"></div>
            
            <h3 style="margin-bottom:8px;">Importar desde Excel</h3>
            <div class="file-upload-area file-upload-compact" onclick="document.getElementById('fileContactos').click()">
                <span style="font-size:1.5em;">📁</span>
                <strong>Click para seleccionar archivo Excel</strong>
                <input type="file" id="fileContactos" style="display:none;" accept=".xlsx,.xls" onchange="importarContactos(event)">
            </div>
            
            <hr style="margin:30px 0;">
            <h3>Registrar Contacto Individual</h3>
            <form id="formContacto" onsubmit="registrarContacto(event)">
                <div class="form-group">
                    <label>Estudiante *</label>
                    <div style="position:relative;">
                        <input type="text" id="estContacto" data-sugerencias="sugerenciasEstContacto" placeholder="Escriba el nombre del estudiante..." autocomplete="off" required>
                        <div id="sugerenciasEstContacto" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Nombre del Padre</label>
                        <input type="text" id="nombrePadre">
                    </div>
                    <div class="form-group">
                        <label>Tel. Padre</label>
                        <input type="tel" id="telPadre">
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Nombre de la Madre</label>
                        <input type="text" id="nombreMadre">
                    </div>
                    <div class="form-group">
                        <label>Tel. Madre</label>
                        <input type="tel" id="telMadre">
                    </div>
                </div>
                <div class="form-group">
                    <label>Tel. Emergencia</label>
                    <input type="tel" id="telEmergencia">
                </div>
                <button type="submit" class="btn btn-primary">💾 Registrar</button>
            </form>
            
            <hr style="margin:40px 0;">
            <h3>Buscar Contactos</h3>
            <div class="search-bar">
                <div style="position:relative;flex:0 1 340px;min-width:180px;">
                    <input type="text" id="buscarContacto" data-sugerencias="sugerenciasBuscarCont" placeholder="🔍 Buscar estudiante..." style="width:100%;" oninput="buscarContactos()">
                    <div id="sugerenciasBuscarCont" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <button class="btn" onclick="abrirEnvioMasivoContactos()" style="background:#128C7E;color:white;font-weight:600;box-shadow:0 2px 8px rgba(18,140,126,0.3);">
                    📣 Envío WhatsApp
                </button>
                <button class="btn" id="btnSinContactos" onclick="toggleFiltroSinContactos()" style="background:#dc2626;color:white;font-weight:600;box-shadow:0 2px 8px rgba(220,38,38,0.3);">
                    🚨 Sin Contactos
                </button>
                <button class="btn" onclick="recargarContactos()" style="background:#17a2b8;color:white;">🔄 Recargar</button>
                <button class="btn btn-success" onclick="exportarContactosPDF()">📥 Exportar</button>
            </div>
            
            <!-- ALERTA DE ESTUDIANTES SIN CONTACTOS -->
            <div id="alertaSinContactos" style="display:none;background:#fee2e2;border-left:4px solid #dc2626;padding:15px 20px;margin:20px 0;border-radius:8px;">
                <div style="display:flex;align-items:center;gap:12px;">
                    <span style="font-size:1.5em;">⚠️</span>
                    <div style="flex:1;">
                        <strong style="color:#991b1b;display:block;margin-bottom:5px;">Estudiantes sin contactos registrados</strong>
                        <p style="color:#7f1d1d;margin:0;font-size:0.9em;">
                            Se encontraron <strong id="contadorSinContactos">0</strong> estudiantes sin ningún contacto de padres registrado.
                        </p>
                    </div>
                </div>
            </div>
            
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Estudiante</th>
                            <th>Padre</th>
                            <th>Tel. Padre</th>
                            <th>Madre</th>
                            <th>Tel. Madre</th>
                            <th>Emergencia</th>
                            <th>Acción</th>
                        </tr>
                    </thead>
                    <tbody id="bodyContactos"></tbody>
                </table>
            </div>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    
    // Mostrar mensaje de carga
    const tbody = document.getElementById('bodyContactos');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#666;">📥 Cargando contactos...</td></tr>';
    
    // Cargar datos desde Google Sheets
    if (CONFIG.urlContactos) {
        cargarDatosDesdeGoogleSheets(CONFIG.urlContactos).then(datos => {
            if (datos && datos.length > 0) {
                // Limpiar datos: eliminar campo Curso si existe
                datosContactos = datos.map(c => {
                    const contactoLimpio = {...c};
                    delete contactoLimpio['Curso'];
                    delete contactoLimpio.curso;
                    return contactoLimpio;
                });
                cargarTablaContactos();
            } else {
                cargarTablaContactos();
            }
        }).catch(error => {
            console.error('Error:', error);
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#dc3545;">⚠️ Error al cargar datos. Por favor recarga la página.</td></tr>';
        });
    } else {
        cargarTablaContactos();
    }
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
        crearAutocompletadoBusqueda('buscarContacto', 'sugerenciasBuscarCont', 'buscarContactos');
        crearAutocompletadoBusqueda('estContacto', 'sugerenciasEstContacto');
    }, 200);
}

function registrarContacto(e) {
    e.preventDefault();
    
    // Verificar si estamos en modo edición
    const modoEdicion = document.getElementById('formContacto').dataset.modoEdicion;
    const indiceEdicion = document.getElementById('formContacto').dataset.indiceEdicion;
    
    const contacto = {
        'Nombre Estudiante': document.getElementById('estContacto').value,
        'Nombre Padre': document.getElementById('nombrePadre').value,
        'Contacto Padre': document.getElementById('telPadre').value,
        'Nombre Madre': document.getElementById('nombreMadre').value,
        'Contacto Madre': document.getElementById('telMadre').value,
        'Contacto Emergencia': document.getElementById('telEmergencia').value
    };
    
    if (modoEdicion === 'true') {
        // Actualizar contacto existente
        datosContactos[parseInt(indiceEdicion)] = contacto;
        if (CONFIG.urlContactos) enviarGoogleSheets(CONFIG.urlContactos, contacto, 'actualizar', parseInt(indiceEdicion));
        mostrarAlerta('alertContactos', '✅ Contacto actualizado correctamente');
        
        // Salir del modo edición
        document.getElementById('formContacto').dataset.modoEdicion = 'false';
        document.getElementById('formContacto').dataset.indiceEdicion = '';
        
        // Cambiar texto del botón de vuelta
        const btnSubmit = document.querySelector('#formContacto button[type="submit"]');
        if (btnSubmit) btnSubmit.textContent = 'Registrar Contacto';
        
        // Ocultar botón cancelar
        const btnCancelar = document.getElementById('btnCancelarEdicionContacto');
        if (btnCancelar) btnCancelar.style.display = 'none';
    } else {
        // Registrar nuevo contacto
        datosContactos.push(contacto);
        if (CONFIG.urlContactos) enviarGoogleSheets(CONFIG.urlContactos, contacto);
        mostrarAlerta('alertContactos', '✅ Contacto registrado');
        
        // Crear notificación en Google Sheets (si está disponible)
        if (typeof notificarNuevoContacto === 'function') {
            const estudiante = contacto['Nombre Estudiante'];
            const nombrePadre = contacto['Nombre Padre'];
            const nombreMadre = contacto['Nombre Madre'];
            notificarNuevoContacto(estudiante, nombrePadre, nombreMadre);
        }
    }
    
    document.getElementById('formContacto').reset();
    cargarTablaContactos();
    buscarContactos(); // Actualizar tabla de búsqueda también
}

function editarContacto(indice) {
    const contacto = datosContactos[indice];
    if (!contacto) return;
    
    // Scroll al formulario
    document.querySelector('#formContacto').scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    // Llenar el formulario con los datos
    document.getElementById('estContacto').value = contacto['Nombre Estudiante'] || contacto['Mombre Estudiante'] || '';
    document.getElementById('nombrePadre').value = contacto['Nombre Padre'] || '';
    document.getElementById('telPadre').value = contacto['Contacto Padre'] || '';
    document.getElementById('nombreMadre').value = contacto['Nombre Madre'] || '';
    document.getElementById('telMadre').value = contacto['Contacto Madre'] || '';
    document.getElementById('telEmergencia').value = contacto['Contacto Emergencia'] || '';
    
    // Marcar el formulario como en modo edición
    document.getElementById('formContacto').dataset.modoEdicion = 'true';
    document.getElementById('formContacto').dataset.indiceEdicion = indice;
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formContacto button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = '✅ Actualizar Contacto';
    
    // Mostrar botón cancelar si no existe
    let btnCancelar = document.getElementById('btnCancelarEdicionContacto');
    if (!btnCancelar) {
        btnCancelar = document.createElement('button');
        btnCancelar.id = 'btnCancelarEdicionContacto';
        btnCancelar.type = 'button';
        btnCancelar.className = 'btn btn-secondary';
        btnCancelar.textContent = '🔄 Cancelar';
        btnCancelar.style.marginLeft = '10px';
        btnCancelar.onclick = cancelarEdicionContacto;
        btnSubmit.parentNode.appendChild(btnCancelar);
    } else {
        btnCancelar.style.display = 'inline-block';
    }
    
    // Resaltar el formulario
    const form = document.getElementById('formContacto');
    form.style.background = '';
    setTimeout(() => {
        form.style.background = '';
    }, 2000);
    
    // Mostrar mensaje informativo
    mostrarAlerta('alertContactos', '✏️ Editando contacto. Realiza los cambios y guarda.', 'info');
}

function cancelarEdicionContacto() {
    // Limpiar formulario
    document.getElementById('formContacto').reset();
    
    // Salir del modo edición
    document.getElementById('formContacto').dataset.modoEdicion = 'false';
    document.getElementById('formContacto').dataset.indiceEdicion = '';
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formContacto button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = 'Registrar Contacto';
    
    // Ocultar botón cancelar
    const btnCancelar = document.getElementById('btnCancelarEdicionContacto');
    if (btnCancelar) btnCancelar.style.display = 'none';
    
    // Ocultar alerta
    document.getElementById('alertContactos').style.display = 'none';
}


function importarContactos(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, {type: 'array'});
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(sheet);
        
        let importados = 0;
        const nuevosContactos = [];
        
        jsonData.forEach(row => {
            const contacto = {
                'Nombre Estudiante': row['Nombre del Estudiante'] || row['Estudiante'] || row['Nombre Estudiante'] || row['Nombre Estudia'] || '',
                'Curso': row['Curso'] || '',
                'Nombre Padre': row['Nombre del Padre'] || row['Padre'] || row['Nombre Padre'] || '',
                'Contacto Padre': row['Contacto del Padre'] || row['Tel. Padre'] || row['Contacto Padre'] || row['Telefono Padre'] || '',
                'Nombre Madre': row['Nombre de la Madre'] || row['Madre'] || row['Nombre Madre'] || '',
                'Contacto Madre': row['Contacto de la Madre'] || row['Tel. Madre'] || row['Contacto Madre'] || row['Telefono Madre'] || '',
                'Contacto Emergencia': row['Contacto de Emergencia'] || row['Emergencia'] || row['Contacto Emergencia'] || row['Tel. Emergencia'] || ''
            };
            if (contacto['Nombre Estudiante'] && contacto['Curso']) {
                datosContactos.push(contacto);
                nuevosContactos.push(contacto);
                importados++;
            }
        });
        
        // Mostrar mensaje inmediatamente
        mostrarAlerta('alertContactos', `📤 Guardando ${importados} contactos en Google Sheets...`);
        cargarTablaContactos();
        
        // Enviar a Google Sheets de forma masiva
        if (CONFIG.urlContactos && nuevosContactos.length > 0) {
            const exitoso = await enviarGoogleSheetsMasivo(CONFIG.urlContactos, nuevosContactos);
            if (exitoso) {
                mostrarAlerta('alertContactos', `✅ ${importados} contactos importados y guardados correctamente`);
            } else {
                mostrarAlerta('alertContactos', `⚠️ ${importados} contactos importados (algunos pueden no haberse guardado en Google Sheets)`);
            }
        } else {
            mostrarAlerta('alertContactos', `✅ ${importados} contactos importados`);
        }
    };
    reader.readAsArrayBuffer(file);
}

function cargarTablaContactos() {
    // 🆕 RESTAURAR EL HEADER ORIGINAL DE 7 COLUMNAS
    const tabla = document.querySelector('#modalContactos table');
    if (tabla) {
        const thead = tabla.querySelector('thead tr');
        thead.innerHTML = `
            <th>Estudiante</th>
            <th>Padre</th>
            <th>Tel. Padre</th>
            <th>Madre</th>
            <th>Tel. Madre</th>
            <th>Emergencia</th>
            <th>Acción</th>
        `;
    }
    
    const tbody = document.getElementById('bodyContactos');
    if (datosContactos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No hay contactos</td></tr>';
        return;
    }
    tbody.innerHTML = datosContactos.map((c, i) => {
        const estudiante = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '-';
        const nombrePadre = c['Nombre Padre'] || c.nombrePadre || '-';
        const telPadre = c['Contacto Padre'] || c.telPadre || '-';
        const nombreMadre = c['Nombre Madre'] || c.nombreMadre || '-';
        const telMadre = c['Contacto Madre'] || c.telMadre || '-';
        const telEmergencia = c['Contacto Emergencia'] || c.telEmergencia || '-';
        
        // Botón de WhatsApp
        let botonesWhatsApp = '<td style="text-align:center;">';
        
        // Verificar si hay al menos un número válido
        const hayNumero = (telPadre !== '-' && telPadre) || (telMadre !== '-' && telMadre) || (telEmergencia !== '-' && telEmergencia);
        
        if (hayNumero) {
            botonesWhatsApp += `<button class="btn btn-success" 
                style="background:#25D366;padding:8px 12px;font-size:0.85em;" 
                onclick="event.stopPropagation(); abrirWhatsAppContacto('${estudiante.replace(/'/g, "\\'")}', '${telPadre}', '${telMadre}', '${telEmergencia}')">
                💬 WhatsApp
            </button>`;
        } else {
            botonesWhatsApp += '<span style="color:#999;font-size:0.85em;">Sin números</span>';
        }
        
        botonesWhatsApp += '</td>';
        
        return `
        <tr onclick="editarContacto(${i})" style="cursor:pointer;" title="Click para editar">
            <td><strong>${estudiante}</strong></td>
            <td>${nombrePadre}</td>
            <td>${telPadre}</td>
            <td>${nombreMadre}</td>
            <td>${telMadre}</td>
            <td>${telEmergencia}</td>
            ${botonesWhatsApp}
        </tr>
    `;
    }).join('');
}

function buscarContactos() {
    // 🆕 RESTAURAR EL HEADER ORIGINAL DE 7 COLUMNAS
    const tabla = document.querySelector('#modalContactos table');
    if (tabla) {
        const thead = tabla.querySelector('thead tr');
        thead.innerHTML = `
            <th>Estudiante</th>
            <th>Padre</th>
            <th>Tel. Padre</th>
            <th>Madre</th>
            <th>Tel. Madre</th>
            <th>Emergencia</th>
            <th>Acción</th>
        `;
    }
    
    const buscar = document.getElementById('buscarContacto').value.toLowerCase().trim();
    const buscarNorm = normalizarNombreCmp(buscar);
    
    const filtrados = datosContactos.filter(c => {
        const estudianteRaw = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
        const estudiante = estudianteRaw.toLowerCase();
        const nombrePadre = (c['Nombre Padre'] || c.nombrePadre || '').toLowerCase();
        const nombreMadre = (c['Nombre Madre'] || c.nombreMadre || '').toLowerCase();
        
        if (!buscar) return true;
        // Coincidencia parcial (mientras se escribe)
        if (estudiante.includes(buscar) || nombrePadre.includes(buscar) || nombreMadre.includes(buscar)) return true;
        // Coincidencia tolerante al orden del nombre (Apellido, Nombre vs Nombre Apellido)
        if (buscarNorm && normalizarNombreCmp(estudianteRaw) === buscarNorm) return true;
        return false;
    });
    
    const tbody = document.getElementById('bodyContactos');
    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#999;">No se encontraron resultados</td></tr>';
        return;
    }
    tbody.innerHTML = filtrados.map(c => {
        const estudiante = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '-';
        const nombrePadre = c['Nombre Padre'] || c.nombrePadre || '-';
        const telPadre = c['Contacto Padre'] || c.telPadre || '-';
        const nombreMadre = c['Nombre Madre'] || c.nombreMadre || '-';
        const telMadre = c['Contacto Madre'] || c.telMadre || '-';
        const telEmergencia = c['Contacto Emergencia'] || c.telEmergencia || '-';
        
        // Encontrar el índice real en datosContactos
        const indiceReal = datosContactos.findIndex(i => i === c);
        
        // Botón de WhatsApp
        let botonesWhatsApp = '<td style="text-align:center;">';
        
        const hayNumero = (telPadre !== '-' && telPadre) || (telMadre !== '-' && telMadre) || (telEmergencia !== '-' && telEmergencia);
        
        if (hayNumero) {
            botonesWhatsApp += `<button class="btn btn-success" 
                style="background:#25D366;padding:8px 12px;font-size:0.85em;" 
                onclick="event.stopPropagation(); abrirWhatsAppContacto('${estudiante.replace(/'/g, "\\'")}', '${telPadre}', '${telMadre}', '${telEmergencia}')">
                💬 WhatsApp
            </button>`;
        } else {
            botonesWhatsApp += '<span style="color:#999;font-size:0.85em;">Sin números</span>';
        }
        
        botonesWhatsApp += '</td>';
        
        return `
        <tr onclick="editarContacto(${indiceReal})" style="cursor:pointer;" title="Click para editar">
            <td><strong>${estudiante}</strong></td>
            <td>${nombrePadre}</td>
            <td>${telPadre}</td>
            <td>${nombreMadre}</td>
            <td>${telMadre}</td>
            <td>${telEmergencia}</td>
            ${botonesWhatsApp}
        </tr>
    `;
    }).join('');
}

// Variable global para controlar el estado del filtro
let filtroSinContactosActivo = false;

function toggleFiltroSinContactos() {
    const btn = document.getElementById('btnSinContactos');
    const alerta = document.getElementById('alertaSinContactos');
    const contador = document.getElementById('contadorSinContactos');
    
    filtroSinContactosActivo = !filtroSinContactosActivo;
    
    if (filtroSinContactosActivo) {
        // Activar filtro
        btn.style.background = '#059669';
        btn.innerHTML = '✅ Mostrando Sin Contactos';
        
        // Obtener estudiantes sin contactos
        const estudiantesSinContactos = obtenerEstudiantesSinContactos();
        
        // Mostrar alerta
        alerta.style.display = 'block';
        contador.textContent = estudiantesSinContactos.length;
        
        // Mostrar en tabla
        mostrarEstudiantesSinContactos(estudiantesSinContactos);
    } else {
        // Desactivar filtro
        btn.style.background = '#dc2626';
        btn.innerHTML = '🚨 Sin Contactos';
        alerta.style.display = 'none';
        
        // Volver a mostrar todos los contactos
        cargarTablaContactos();
    }
}

function obtenerEstudiantesSinContactos() {
    // Normalizar nombres para comparar sin importar el orden (Apellido, Nombre vs
    // Nombre Apellido), acentos, comas o espacios.
    const normalizarNombre = (nombre) => normalizarNombreCmp(nombre);
    
    // Obtener lista de estudiantes que SÍ tienen contactos registrados
    const estudiantesConContactos = new Set(
        datosContactos.map(c => {
            const nombre = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
            return normalizarNombre(nombre);
        }).filter(n => n !== '')
    );
    
    console.log('📊 Estudiantes con contactos:', estudiantesConContactos.size);
    
    // Filtrar estudiantes que NO están en esa lista
    const estudiantesSinContactos = datosEstudiantes.filter(est => {
        const nombre = est['Nombre Completo'] || est.nombre || est.Nombre || '';
        const nombreNormalizado = normalizarNombre(nombre);
        return nombreNormalizado !== '' && !estudiantesConContactos.has(nombreNormalizado);
    });
    
    console.log(`📊 Estudiantes sin contactos: ${estudiantesSinContactos.length}`);
    console.log('📋 Lista:', estudiantesSinContactos.map(e => e['Nombre Completo']).slice(0, 5));
    return estudiantesSinContactos;
}

function mostrarEstudiantesSinContactos(estudiantes) {
    const tabla = document.querySelector('#modalContactos table');
    
    if (!tabla) return;
    
    // 🆕 CAMBIAR EL HEADER A 3 COLUMNAS
    const thead = tabla.querySelector('thead tr');
    thead.innerHTML = `
        <th>Estudiante</th>
        <th>Curso</th>
        <th>Contacto</th>
        <th>Acción</th>
    `;
    
    const tbody = document.getElementById('bodyContactos');
    
    if (estudiantes.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center;padding:40px;color:#059669;">
                    <div style="font-size:3em;margin-bottom:15px;">✅</div>
                    <strong style="font-size:1.2em;">¡Excelente!</strong>
                    <p style="margin-top:10px;color:#666;">Todos los estudiantes tienen contactos registrados</p>
                </td>
            </tr>
        `;
        return;
    }
    
    tbody.innerHTML = estudiantes.map(est => {
        const nombre = est['Nombre Completo'] || est.nombre || est.Nombre || '-';
        const curso = est.Curso || est.curso || '-';
        
        return `
        <tr>
            <td><strong>${nombre}</strong></td>
            <td>${curso}</td>
            <td style="font-style:italic;">Sin contacto registrado</td>
            <td>
                <button class="btn btn-sm" onclick="agregarContactoRapido('${nombre.replace(/'/g, "\\'")}', '${curso}')" 
                        style="background:#059669;color:white;padding:5px 12px;font-size:0.85em;">
                    ➕ Agregar
                </button>
            </td>
        </tr>
        `;
    }).join('');
}

function agregarContactoRapido(nombreEstudiante, curso) {
    // Scroll al formulario
    document.querySelector('#formContacto').scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    // Llenar el nombre del estudiante
    document.getElementById('estContacto').value = nombreEstudiante;
    
    // Focus en el primer campo de contacto
    setTimeout(() => {
        document.getElementById('nombrePadre').focus();
    }, 500);
    
    // Mostrar alerta
    mostrarAlerta('alertContactos', `✏️ Agregando contacto para: ${nombreEstudiante} (${curso})`);
}

function exportarContactos() {
    if (datosContactos.length === 0) return alert('No hay datos');
    const ws = XLSX.utils.json_to_sheet(datosContactos);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Contactos");
    XLSX.writeFile(wb, `Contactos_${new Date().toISOString().split('T')[0]}.xlsx`);
}

// ==================
// MODAL ESTUDIANTES
// ==================
function crearModalEstudiantes() {
    const html = `
<div id="modalEstudiantes" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>👥 Listado de Estudiantes</h2>
            <span class="close" onclick="closeModal('modalEstudiantes')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertEstudiantes" style="display:none;"></div>
            
            <h3 style="margin-bottom:8px;">Importar desde Excel</h3>
            <div class="file-upload-area file-upload-compact" onclick="document.getElementById('fileEstudiantes').click()">
                <span style="font-size:1.5em;">📁</span>
                <strong>Click para seleccionar archivo Excel</strong>
                <input type="file" id="fileEstudiantes" style="display:none;" accept=".xlsx,.xls" onchange="importarEstudiantes(event)">
            </div>
            
            <hr style="margin:30px 0;">
            <h3>Agregar Estudiante</h3>
            <form id="formEstudiante" onsubmit="registrarEstudiante(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label>Nombre Completo *</label>
                        <input type="text" id="nombreEst" required>
                    </div>
                    <div class="form-group">
                        <label>Curso *</label>
                        <select id="cursoEst" required>
                            <option value="">Seleccione</option>
                            ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <button type="submit" class="btn btn-primary">💾 Agregar</button>
            </form>
            
            <hr style="margin:40px 0;">
            <h3>Buscar Estudiantes</h3>
            <div class="search-bar">
                <div style="position:relative;flex:1;min-width:200px;">
                    <input type="text" id="buscarEst" data-sugerencias="sugerenciasBuscarEst" placeholder="🔍 Buscar estudiante..." style="width:100%;" oninput="buscarEstudiantes()">
                    <div id="sugerenciasBuscarEst" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <select id="filtrarCursoEst" onchange="buscarEstudiantes()">
                    <option value="">Todos</option>
                    ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
                <button class="btn" onclick="recargarEstudiantes()" style="background:#17a2b8;color:white;">🔄 Recargar</button>
                <button class="btn btn-success" onclick="exportarEstudiantesPDF()">📥 Exportar</button>
                <button class="btn" onclick="verCondicionales()" style="background:#d97706;color:white;">⚠️ Condicionales</button>
            </div>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Nombre</th>
                            <th>Curso</th>
                            <th>Estado</th>
                        </tr>
                    </thead>
                    <tbody id="bodyEstudiantes"></tbody>
                </table>
            </div>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    
    // Mostrar mensaje de carga
    const tbody = document.getElementById('bodyEstudiantes');
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:40px;color:#666;">📥 Cargando estudiantes...</td></tr>';
    
    // Cargar datos desde Google Sheets
    if (CONFIG.urlEstudiantes) {
        cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes).then(datos => {
            if (datos && datos.length > 0) {
                datosEstudiantes = datos;
                cargarTablaEstudiantes();
                actualizarDatalistsEstudiantes(); // Actualizar listas desplegables
            } else {
                cargarTablaEstudiantes();
            }
        }).catch(error => {
            console.error('Error:', error);
            tbody.innerHTML = '<tr><td colspan="2" style="text-align:center;padding:40px;color:#dc3545;">⚠️ Error al cargar datos. Por favor recarga la página.</td></tr>';
        });
    } else {
        cargarTablaEstudiantes();
    }
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
        crearAutocompletadoBusqueda('buscarEst', 'sugerenciasBuscarEst', 'buscarEstudiantes');
    }, 200);
}

function registrarEstudiante(e) {
    e.preventDefault();
    const est = {
        'Nombre Completo': document.getElementById('nombreEst').value,
        'Curso': document.getElementById('cursoEst').value,
        'Año Escolar': ANIO_ACTIVO
    };
    datosEstudiantes.push(est);
    if (CONFIG.urlEstudiantes) enviarGoogleSheets(CONFIG.urlEstudiantes, est);
    mostrarAlerta('alertEstudiantes', '✅ Estudiante agregado');
    document.getElementById('formEstudiante').reset();
    cargarTablaEstudiantes();
}

function importarEstudiantes(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, {type: 'array'});
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(sheet);
        
        let importados = 0;
        const nuevosEstudiantes = [];
        
        jsonData.forEach(row => {
            const est = {
                'Nombre Completo': row['Nombre Completo'] || row['Nombre'] || '',
                'Curso': row['Curso'] || '',
                'Año Escolar': ANIO_ACTIVO
            };
            if (est['Nombre Completo'] && est['Curso']) {
                datosEstudiantes.push(est);
                nuevosEstudiantes.push(est);
                importados++;
            }
        });
        
        // Mostrar mensaje inmediatamente
        mostrarAlerta('alertEstudiantes', `📤 Guardando ${importados} estudiantes en Google Sheets...`);
        cargarTablaEstudiantes();
        actualizarDatalistsEstudiantes(); // Actualizar las listas desplegables
        
        // Enviar a Google Sheets de forma masiva (todos de una vez)
        if (CONFIG.urlEstudiantes && nuevosEstudiantes.length > 0) {
            const exitoso = await enviarGoogleSheetsMasivo(CONFIG.urlEstudiantes, nuevosEstudiantes);
            if (exitoso) {
                mostrarAlerta('alertEstudiantes', `✅ ${importados} estudiantes importados y guardados correctamente`);
            } else {
                mostrarAlerta('alertEstudiantes', `⚠️ ${importados} estudiantes importados (algunos pueden no haberse guardado en Google Sheets)`);
            }
        } else {
            mostrarAlerta('alertEstudiantes', `✅ ${importados} estudiantes importados`);
        }
    };
    reader.readAsArrayBuffer(file);
}

// Función para actualizar todos los datalists de estudiantes
function actualizarDatalistsEstudiantes() {
    console.log('Actualizando datalists. Total estudiantes:', datosEstudiantes.length);
    
    // Actualizar datalist en Incidencias
    const listaEst1 = document.getElementById('listaEst1');
    if (listaEst1) {
        listaEst1.innerHTML = datosEstudiantes.map(e => {
            const nombre = e['Nombre Completo'] || e.nombre || '';
            return `<option value="${nombre}">`;
        }).join('');
        console.log('Datalist Incidencias actualizado con', datosEstudiantes.length, 'estudiantes');
    }
    
    // Actualizar datalist en Tardanzas - CON DATA-CURSO
    const listaEst2 = document.getElementById('listaEst2');
    if (listaEst2) {
        listaEst2.innerHTML = datosEstudiantes.map(e => {
            const nombre = e['Nombre Completo'] || e.nombre || '';
            const curso = e['Curso'] || e.curso || '';
            return `<option value="${nombre}" data-curso="${curso}">`;
        }).join('');
        console.log('Datalist Tardanzas actualizado con', datosEstudiantes.length, 'estudiantes');
    }
    
    // Actualizar datalist en Reportes
    const listaEstReporte = document.getElementById('listaEstReporte');
    if (listaEstReporte) {
        listaEstReporte.innerHTML = datosEstudiantes.map(e => {
            const nombre = e['Nombre Completo'] || e.nombre || '';
            return `<option value="${nombre}">`;
        }).join('');
    }
}

// Alias para compatibilidad
const actualizarListasEstudiantes = actualizarDatalistsEstudiantes;

function cargarTablaEstudiantes() {
    const tbody = document.getElementById('bodyEstudiantes');
    if (datosEstudiantes.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:40px;color:#999;">No hay estudiantes</td></tr>';
        return;
    }
    tbody.innerHTML = datosEstudiantes.map(filaEstudianteHTML).join('');
}

function buscarEstudiantes() {
    const buscar = document.getElementById('buscarEst').value.toLowerCase().trim();
    const curso = document.getElementById('filtrarCursoEst').value;
    
    const filtrados = datosEstudiantes.filter(e => {
        const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
        const cursoE = e['Curso'] || e.curso || '';
        
        const matchNombre = !buscar || nombre.includes(buscar);
        const matchCurso = !curso || curso === 'Todos' || cursoE === curso;
        return matchNombre && matchCurso;
    });
    
    const tbody = document.getElementById('bodyEstudiantes');
    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:40px;color:#999;">No se encontraron resultados</td></tr>';
        return;
    }
    tbody.innerHTML = filtrados.map(filaEstudianteHTML).join('');
}

function exportarEstudiantes() {
    if (datosEstudiantes.length === 0) return alert('No hay datos');
    const ws = XLSX.utils.json_to_sheet(datosEstudiantes);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Estudiantes");
    XLSX.writeFile(wb, `Estudiantes_${new Date().toISOString().split('T')[0]}.xlsx`);
}

// ==================
// MODAL REUNIONES Y ACUERDOS
// ==================
function crearModalReuniones() {
    const html = `
<div id="modalReuniones" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>🤝 Reuniones y Acuerdos con Padres</h2>
            <span class="close" onclick="closeModal('modalReuniones')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertReuniones" style="display:none;"></div>
            
            <!-- Estadísticas -->
            <div class="stats-grid">
                <div class="stat-card" style="background:linear-gradient(135deg,#eff6ff,#dbeafe);color:white;border-radius:12px;">
                    <h4 style="color:#1e3a5f;margin:0 0 8px;">Total de Reuniones</h4>
                    <div class="number" id="totalReuniones" style="color:#1e3a5f;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#f0fdf4,#dcfce7);color:white;border-radius:12px;">
                    <h4 style="color:#059669;margin:0 0 8px;">Este Mes</h4>
                    <div class="number" id="reunionesMes" style="color:#059669;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#faf5ff,#ede9fe);color:white;border-radius:12px;">
                    <h4 style="color:#7c3aed;margin:0 0 8px;">Acuerdos Activos</h4>
                    <div class="number" id="acuerdosActivos" style="color:#7c3aed;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#fffbeb,#fef3c7);color:white;border-radius:12px;">
                    <h4 style="color:#d97706;margin:0 0 8px;">Seguimientos Pendientes</h4>
                    <div class="number" id="seguimientosPendientes" style="color:#d97706;font-size:2em;font-weight:700;">0</div>
                </div>
            </div>
            
            <h3>📝 Registrar Nueva Reunión</h3>
            <form id="formReunion" onsubmit="registrarReunion(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label>Fecha y Hora *</label>
                        <input type="datetime-local" id="fechaReunion" required>
                    </div>
                    <div class="form-group">
                        <label>Tipo de Reunión *</label>
                        <select id="tipoReunion" required>
                            <option value="">Seleccione</option>
                            <option value="Presencial">🏫 Presencial</option>
                            <option value="Llamada telefónica">📞 Llamada telefónica</option>
                        </select>
                    </div>
                    <div class="form-group" style="position:relative;">
                        <label>Estudiante *</label>
                        <input type="text" 
                               id="estudianteReunion" 
                               required 
                               autocomplete="off"
                               oninput="filtrarEstudiantesReunion()"
                               onfocus="mostrarSugerenciasReunion()"
                               placeholder="Escribe el nombre del estudiante...">
                        <div id="sugerenciasReunion" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Curso *</label>
                        <select id="cursoReunion" required>
                            <option value="">Seleccione</option>
                            ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Padre/Madre Presente *</label>
                        <select id="padrePresente" required>
                            <option value="">Seleccione</option>
                            <option value="Madre">Madre</option>
                            <option value="Padre">Padre</option>
                            <option value="Ambos padres">Ambos padres</option>
                            <option value="Tutor/a">Tutor/a</option>
                            <option value="Otro familiar">Otro familiar</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Nombre del Padre/Madre</label>
                        <select id="selectPadreReunion" style="display:none;width:100%;padding:8px 12px;border:1px solid #d1d5db;border-radius:6px;font-size:0.95em;cursor:pointer;" onchange="onSelectPadreReunion(this.value)">
                            <option value="">-- Seleccione el padre/madre --</option>
                        </select>
                        <input type="text" id="nombrePadreReunion" placeholder="Nombre completo">
                    </div>
                    <div class="form-group">
                        <label>Personal UGC/Docente *</label>
                        <input type="text" id="docenteReunion" required>
                    </div>
                </div>
                <div class="form-group">
                    <label>Motivo de la Reunión *</label>
                    <select id="motivoReunion" required onchange="onCambioMotivoReunion()">
                        <option value="">Seleccione</option>
                        <option value="Indisciplina en el aula">Indisciplina en el aula</option>
                        <option value="Tardanzas frecuentes">Tardanzas frecuentes</option>
                        <option value="Uso de dispositivos tecnológicos sin autorización">Uso de dispositivos tecnológicos sin autorización</option>
                        <option value="Uso de lenguaje obsceno o soez">Uso de lenguaje obsceno o soez</option>
                        <option value="Faltas frecuentes por uniformidad">Faltas frecuentes por uniformidad</option>
                        <option value="Presentación personal (corte de pelo, uso correcto del uniforme)">Presentación personal (corte de pelo, uso correcto del uniforme)</option>
                        <option value="Presentación personal (uñas postizas, maquillaje, tintes o mechones)">Presentación personal (uñas postizas, maquillaje, tintes o mechones)</option>
                        <option value="Agresión verbal">Agresión verbal</option>
                        <option value="Bullying">Bullying</option>
                        <option value="Falta de respeto a compañero/a">Falta de respeto a compañero/a</option>
                        <option value="Falta de respeto a maestro/a">Falta de respeto a maestro/a</option>
                        <option value="Falta de respeto a personal administrativo o de apoyo">Falta de respeto a personal administrativo o de apoyo</option>
                        <option value="Desafío a la autoridad">Desafío a la autoridad</option>
                        <option value="Daño a mobiliario de la escuela">Daño a mobiliario de la escuela</option>
                        <option value="Daño a pertenencia de compañero/a">Daño a pertenencia de compañero/a</option>
                        <option value="Uso inadecuado de redes sociales">Uso inadecuado de redes sociales</option>
                        <option value="Fraude académico / copia en evaluaciones">Fraude académico / copia en evaluaciones</option>
                        <option value="Conducta inapropiada en actos cívicos o actividades institucionales">Conducta inapropiada en actos cívicos o actividades institucionales</option>
                        <option value="Agresión física">Agresión física</option>
                        <option value="Cyberbullying">Cyberbullying</option>
                        <option value="Salida del centro sin autorización">Salida del centro sin autorización</option>
                        <option value="Consumo o portación de sustancias prohibidas">Consumo o portación de sustancias prohibidas</option>
                        <option value="Portación de objetos peligrosos o prohibidos">Portación de objetos peligrosos o prohibidos</option>
                        <option value="Falsificación de firma o documentos">Falsificación de firma o documentos</option>
                        <option value="Otro">Otro</option>
                    </select>
                    <input type="text" id="motivoReunionOtro" placeholder="Escriba el motivo de la reunión..." style="width:100%;margin-top:8px;display:none;">
                    <div id="tardanzasReunionHelper" style="display:none;margin-top:10px;padding:12px 14px;border:1px dashed #d97706;border-radius:8px;background:#fff7ed;">
                        <div id="reunionHelperTexto" style="font-size:0.9em;color:#92400e;margin-bottom:8px;">💡 Para agilizar el acta puede añadir los acuerdos sugeridos para este motivo.</div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                            <button type="button" id="btnTardanzasReunion" onclick="agregarTardanzasAlActa()" style="display:none;background:#d97706;color:#fff;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:0.9em;font-weight:600;white-space:nowrap;">➕ Añadir tardanzas del estudiante</button>
                            <button type="button" id="btnAcuerdosReunion" onclick="agregarAcuerdosSugeridos()" style="background:#1e3a5f;color:#fff;border:none;padding:8px 14px;border-radius:6px;cursor:pointer;font-size:0.9em;font-weight:600;white-space:nowrap;">📝 Añadir acuerdos sugeridos</button>
                        </div>
                        <span id="tardanzasReunionInfo" style="display:block;margin-top:8px;font-size:0.85em;color:#6b7280;"></span>
                    </div>
                </div>
                <div class="form-group">
                    <label>Situación Tratada *</label>
                    <textarea id="situacionTratada" required placeholder="Describa detalladamente la situación discutida en la reunión..."></textarea>
                </div>
                <div class="form-group">
                    <label>Acuerdos Establecidos *</label>
                    <textarea id="acuerdosEstablecidos" required placeholder="Liste los acuerdos y compromisos establecidos con los padres..."></textarea>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Fecha de Seguimiento</label>
                        <input type="date" id="fechaSeguimiento">
                    </div>
                    <div class="form-group">
                        <label>Estado del Acuerdo *</label>
                        <select id="estadoAcuerdo" required>
                            <option value="En seguimiento">En seguimiento</option>
                            <option value="Cumplido">Cumplido</option>
                            <option value="No cumplido">No cumplido</option>
                            <option value="Parcialmente cumplido">Parcialmente cumplido</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label>Observaciones Adicionales</label>
                    <textarea id="observacionesReunion" placeholder="Notas, observaciones o compromisos adicionales..."></textarea>
                </div>
                <button type="submit" class="btn btn-primary">💾 Registrar Reunión</button>
            </form>
            
            <hr style="margin:40px 0;">
            <h3>🔍 Buscar Reuniones</h3>
            <div class="search-bar">
                <div style="position:relative;flex:1;min-width:200px;">
                    <input type="text" id="buscarReunion" data-sugerencias="sugerenciasBuscarReun" placeholder="🔍 Buscar por estudiante..." style="width:100%;" oninput="buscarReuniones()">
                    <div id="sugerenciasBuscarReun" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <select id="filtrarCursoReunion" onchange="buscarReuniones()">
                    <option value="">Todos los cursos</option>
                    ${CURSOS.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
                <select id="filtrarEstadoReunion" onchange="buscarReuniones()">
                    <option value="">Todos los estados</option>
                    <option value="En seguimiento">En seguimiento</option>
                    <option value="Cumplido">Cumplido</option>
                    <option value="No cumplido">No cumplido</option>
                    <option value="Parcialmente cumplido">Parcialmente cumplido</option>
                </select>
                <button class="btn" onclick="recargarReuniones()" style="background:#17a2b8;color:white;">🔄 Recargar</button>
                <button class="btn btn-success" onclick="exportarReunionesPDF()">📥 Exportar</button>
            </div>
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th style="width:8%;">Fecha</th>
                            <th style="width:6%;">Tipo</th>
                            <th style="width:12%;">Estudiante</th>
                            <th style="width:11%;">Padre/Madre</th>
                            <th style="width:7%;">¿Asistió?</th>
                            <th style="width:7%;">Reuniones</th>
                            <th style="width:15%;">Motivo</th>
                            <th style="width:10%;">Estado</th>
                            <th style="width:8%;">Seguimiento</th>
                            <th style="width:16%;">Acciones</th>
                        </tr>
                    </thead>
                    <tbody id="bodyReuniones"></tbody>
                </table>
            </div>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    document.getElementById('fechaReunion').value = new Date().toISOString().slice(0,16);
    
    // Cargar estudiantes
    setTimeout(() => {
        if (CONFIG.urlEstudiantes) {
            console.log('Cargando estudiantes desde Google Sheets (Reuniones)...');
            cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes).then(datos => {
                if (datos && datos.length > 0) {
                    datosEstudiantes = datos;
                    console.log('Estudiantes cargados (Reuniones):', datosEstudiantes.length);
                    actualizarDatalistsEstudiantes();
                }
            }).catch(error => {
                console.error('Error cargando estudiantes:', error);
                if (datosEstudiantes.length > 0) {
                    actualizarDatalistsEstudiantes();
                }
            });
        } else if (datosEstudiantes.length > 0) {
            actualizarDatalistsEstudiantes();
        }
    }, 100);
    
    // Mostrar mensaje de carga
    const tbody = document.getElementById('bodyReuniones');
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:40px;color:#666;">📥 Cargando reuniones...</td></tr>';
    
    // Cargar datos desde Google Sheets
    if (CONFIG.urlReuniones) {
        cargarDatosDesdeGoogleSheets(CONFIG.urlReuniones).then(datos => {
            if (datos && datos.length > 0) {
                datosReuniones = datos;
                cargarTablaReuniones();
                actualizarEstadisticasReuniones();
            } else {
                cargarTablaReuniones();
                actualizarEstadisticasReuniones();
            }
        }).catch(error => {
            console.error('Error:', error);
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#dc3545;">⚠️ Error al cargar datos. Por favor recarga la página.</td></tr>';
        });
    } else {
        cargarTablaReuniones();
        actualizarEstadisticasReuniones();
    }
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
        crearAutocompletadoBusqueda('buscarReunion', 'sugerenciasBuscarReun', 'buscarReuniones');
    }, 200);
}


// ==================
// MODAL MAESTROS
// ==================

// Variable global para datos de maestros
let datosMaestros = [];

function crearModalMaestros() {
    const html = `
<div id="modalMaestros" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>👨‍🏫 Gestión de Maestros</h2>
            <span class="close" onclick="closeModal('modalMaestros')">&times;</span>
        </div>
        <div class="modal-body">
            
            <!-- SECCIÓN 1: REGISTRO DE DOCENTES -->
            <div class="alert alert-success" id="alertMaestros" style="display:none;"></div>
            
            <h3>📝 Registro de Docentes</h3>
            <p style="color:#666;font-size:0.9em;margin-bottom:20px;">Registra nuevos docentes en el sistema</p>
            
            <form id="formMaestro" onsubmit="registrarMaestro(event)">
                <div class="form-row">
                    <div class="form-group">
                        <label>Nombre del Docente *</label>
                        <input type="text" id="nombreMaestro" placeholder="Ej: Ana María Pérez" required>
                    </div>
                    <div class="form-group">
                        <label>Teléfono *</label>
                        <input type="tel" id="telefonoMaestro" placeholder="Ej: 809-555-1234" required>
                    </div>
                </div>
                <button type="submit" class="btn btn-success">💾 Registrar Docente</button>
            </form>
            
            <hr style="margin:40px 0;">
            
            <!-- SECCIÓN 2: MENSAJES PARA DOCENTES -->
            <h3>💬 Mensajes para Docentes</h3>
            <p style="color:#666;font-size:0.9em;margin-bottom:20px;">Envía comunicaciones oficiales por WhatsApp</p>
            
            <div class="alert alert-info" id="alertMensajeMaestro" style="display:none;"></div>
            
            <form id="formMensajeMaestro">
                <div class="form-row">
                    <div class="form-group">
                        <label>Seleccionar Docente *</label>
                        <div style="position:relative;">
                            <input type="text" 
                                   id="docenteSeleccionado" 
                                   placeholder="Escribe el nombre del docente..."
                                   autocomplete="off"
                                   oninput="filtrarMaestros()"
                                   onfocus="mostrarSugerenciasMaestros()"
                                   required>
                            <div id="sugerenciasMaestros" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                            <input type="hidden" id="telefonoDocenteSeleccionado">
                        </div>
                        <button type="button" id="btnHorarioDocente" onclick="verHorarioDocente()" style="display:none;margin-top:8px;background:#0891b2;color:#fff;border:none;padding:8px 14px;border-radius:8px;cursor:pointer;font-weight:600;font-size:0.9em;">📅 Horario</button>
                    </div>

                    <div class="form-group">
                        <label>Seleccionar Estudiante *</label>
                        <div style="position:relative;">
                            <input type="text" 
                                   id="estudianteSeleccionado" 
                                   placeholder="Escribe el nombre del estudiante..."
                                   autocomplete="off"
                                   oninput="filtrarEstudiantesMaestros()"
                                   onfocus="mostrarSugerenciasEstudiantesMaestros()"
                                   required>
                            <div id="sugerenciasEstudiantesMaestros" style="display:none;position:absolute;z-index:1000;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                        </div>
                    </div>
                </div>
                
                <div class="form-group">
                    <label>Tipo de Mensaje *</label>
                    <select id="tipoMensajeMaestro" onchange="generarMensajeMaestro()" required>
                        <option value="">-- Seleccione un tipo de mensaje --</option>
                        <option value="oficina">El/la estudiante estuvo conmigo en la oficina.</option>
                        <option value="tenis">Por hoy el/la estudiante permanecerá en el aula con tenis.</option>
                        <option value="sin_correa">Por hoy el/la estudiante permanecerá en el aula sin correa.</option>
                        <option value="uniforme_ef">Por hoy el/la estudiante permanecerá en el aula con uniforme de Educación Física.</option>
                        <option value="medias_color">Por hoy el/la estudiante permanecerá en el aula con medias de color:</option>
                        <option value="traer_correa">Enviado al aula el/la estudiante nos comunicamos con sus padres y traerán su correa.</option>
                        <option value="traer_zapatos">Enviado al aula el/la estudiante nos comunicamos con sus padres y traerán sus zapatos.</option>
                        <option value="traer_tenis">Enviado al aula el/la estudiante nos comunicamos con sus padres y traerán sus tenis.</option>
                        <option value="traer_medias">Enviado al aula el/la estudiante nos comunicamos con sus padres y traerán sus medias blancas.</option>
                        <option value="traer_uniforme">Enviado al aula el/la estudiante nos comunicamos con sus padres y traerán su uniforme correcto.</option>
                        <option value="no_comunicamos">Llamamos a los padres del/la estudiante y no pudimos comunicarnos.</option>
                        <option value="salida">El/la estudiante tiene salida ahora.</option>
                        <option value="otro">Otro (escribir mensaje personalizado)</option>
                    </select>
                </div>
                
                <!-- CAMPO PARA MENSAJE PERSONALIZADO -->
                <div id="campoMensajePersonalizado" style="display:none;" class="form-group">
                    <label>Mensaje Personalizado *</label>
                    <textarea id="mensajePersonalizado" rows="4" style="width:100%;padding:12px;border:2px solid #e0e0e0;border-radius:8px;font-size:1em;font-family:inherit;" placeholder="Escriba aquí su mensaje personalizado..."></textarea>
                </div>
                
                <!-- VISTA PREVIA DEL MENSAJE (EDITABLE) -->
                <div id="vistaPreviaMensaje" style="display:none;margin-bottom:20px;">
                    <label style="display:block;color:#555;font-weight:600;margin-bottom:8px;font-size:0.95em;">
                        📱 Vista Previa del Mensaje (Editable):
                    </label>
                    <textarea id="contenidoMensaje" rows="8" style="width:100%;padding:15px;border:2px solid #059669;border-radius:8px;font-size:0.95em;font-family:inherit;line-height:1.6;resize:vertical;"></textarea>
                    <p style="color:#666;font-size:0.85em;margin-top:8px;font-style:italic;">
                        💡 Puedes editar el mensaje directamente antes de enviarlo
                    </p>
                </div>
                
                <button type="button" id="btnEnviarWhatsAppMaestro" onclick="enviarWhatsAppMaestro()" class="btn btn-success" style="background:#25D366;" disabled>
                    💬 Enviar por WhatsApp
                </button>
            </form>
            
            <hr style="margin:40px 0;">
            
            <!-- SECCIÓN 3: CONSULTA DE HORARIOS -->
            <h3>📅 Consulta de Horarios</h3>
            <p style="color:#666;font-size:0.9em;margin-bottom:20px;">Selecciona un curso para ver qué docente se encuentra en él ahora mismo</p>
            
            <div id="seccionHorarios">
                <div style="display:flex;align-items:center;justify-content:space-between;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px 18px;margin-bottom:20px;flex-wrap:wrap;gap:10px;">
                    <div style="display:flex;align-items:center;gap:8px;">
                        <span style="width:8px;height:8px;background:#10b981;border-radius:50%;display:inline-block;animation:pulseVerde 1.5s infinite;"></span>
                        <span style="font-size:0.8em;color:#059669;font-weight:600;">EN VIVO</span>
                    </div>
                    <div style="font-family:monospace;font-size:1.2em;font-weight:700;color:#065f46;" id="relojHorario">--:--:--</div>
                    <div style="background:#dcfce7;color:#166534;padding:4px 12px;border-radius:20px;font-size:0.82em;font-weight:600;" id="periodoHorario">Calculando...</div>
                </div>
                
                <p style="font-size:0.85em;color:#555;margin-bottom:10px;font-weight:600;">Selecciona un curso:</p>
                <div id="cursosHorarioGrid" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;"></div>
                <div id="resultadoHorario" style="display:none;"></div>
            </div>
            
            <style>
                @keyframes pulseVerde { 0%,100%{opacity:1;} 50%{opacity:0.2;} }
                .curso-horario-btn { padding:8px 14px;border-radius:8px;border:1px solid #d1d5db;background:#f9fafb;cursor:pointer;font-size:0.85em;font-weight:600;transition:all 0.2s;font-family:inherit; }
                .curso-horario-btn:hover { background:#d1fae5;border-color:#10b981;color:#065f46; }
                .curso-horario-btn.activo { background:#10b981;border-color:#10b981;color:white; }
            </style>
            
        </div>
    </div>
</div>`;
    
    document.getElementById('modalContainer').innerHTML = html;
    
    // Cargar datos de docentes. Usa URL_BASE directamente (evita URLs viejas guardadas)
    // y prueba la hoja "Maestros"; si viene vacía, intenta con "Docentes".
    (function cargarDocentesMensajes() {
        cargarDatosDesdeGoogleSheets(URL_BASE + '?hoja=Docentes').then(function (datos) {
            datosMaestros = Array.isArray(datos) ? datos : [];
            console.log('✅ Docentes (hoja "Docentes"):', datosMaestros.length);
            if (datosMaestros.length > 0) {
                console.log('🔎 Columnas:', Object.keys(datosMaestros[0]));
                return;
            }
            console.warn('⚠️ "Docentes" vino vacía; intentando hoja "Maestros"...');
            return cargarDatosDesdeGoogleSheets(URL_BASE + '?hoja=Maestros').then(function (d2) {
                datosMaestros = Array.isArray(d2) ? d2 : [];
                console.log('✅ Docentes (hoja "Maestros"):', datosMaestros.length);
                if (datosMaestros.length > 0) console.log('🔎 Columnas:', Object.keys(datosMaestros[0]));
                else console.warn('⚠️ Ni "Docentes" ni "Maestros" devolvieron datos.');
            });
        }).catch(function (err) {
            console.error('Error al cargar docentes:', err);
        });
    })();
    
    // Inicializar sección de horarios
    inicializarConsultaHorarios();
}

// Registrar nuevo maestro
function registrarMaestro(e) {
    e.preventDefault();
    
    const maestro = {
        'Nombre Docente': document.getElementById('nombreMaestro').value.trim(),
        'Teléfono Docente': document.getElementById('telefonoMaestro').value.trim()
    };
    
    // Enviar a Google Sheets
    if (CONFIG.urlMaestros) {
        enviarGoogleSheets(CONFIG.urlMaestros, maestro);
        datosMaestros.push(maestro);
    }
    
    mostrarAlerta('alertMaestros', '✅ Docente registrado correctamente');
    document.getElementById('formMaestro').reset();
}

// Obtiene el nombre/teléfono del docente aunque la columna se llame distinto
function nombreDocenteDe(m) {
    return (m['Nombre Docente'] || m['Nombre del Docente'] || m['Nombre'] || m['Docente'] ||
            m['Maestro'] || m['Nombre Maestro'] || m['nombre'] || m['NOMBRE'] || '').toString();
}
function telefonoDocenteDe(m) {
    return (m['Teléfono Docente'] || m['Telefono Docente'] || m['Teléfono'] || m['Telefono'] ||
            m['Celular'] || m['Contacto'] || m['Teléfono Maestro'] || m['telefono'] || '').toString();
}

// Autocompletado de maestros
function filtrarMaestros() {
    const input = document.getElementById('docenteSeleccionado').value.toLowerCase();
    const suggestions = document.getElementById('sugerenciasMaestros');
    // Al reescribir el nombre, la selección deja de ser válida: ocultar botón Horario
    const btnHor = document.getElementById('btnHorarioDocente');
    if (btnHor) btnHor.style.display = 'none';

    if (input.length < 2) {
        suggestions.style.display = 'none';
        return;
    }

    if (!Array.isArray(datosMaestros) || datosMaestros.length === 0) {
        console.warn('⚠️ La lista de docentes está vacía. Revisa la hoja "Maestros" o la URL configurada.');
        // Intentar (re)cargar por si no se cargó al abrir el módulo
        if (CONFIG.urlMaestros && !filtrarMaestros._recargando) {
            filtrarMaestros._recargando = true;
            cargarDatosDesdeGoogleSheets(CONFIG.urlMaestros).then(function (datos) {
                if (Array.isArray(datos)) datosMaestros = datos;
                filtrarMaestros._recargando = false;
                filtrarMaestros();
            }).catch(function () { filtrarMaestros._recargando = false; });
        }
        suggestions.style.display = 'none';
        return;
    }
    
    const filtrados = datosMaestros.filter(m => {
        const nombre = nombreDocenteDe(m).toLowerCase();
        return nombre.includes(input);
    });
    
    if (filtrados.length === 0) {
        suggestions.style.display = 'none';
        return;
    }
    
    suggestions.innerHTML = filtrados.map(m => {
        const nombre = nombreDocenteDe(m);
        const telefono = telefonoDocenteDe(m);
        return `
            <div style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;" 
                 class="sugerencia-item" 
                 
                 onclick="seleccionarMaestro('${nombre.replace(/'/g, "\\'")}', '${telefono.replace(/'/g, "\\'")}')">
                <strong>${nombre}</strong><br>
                <small style="color:#666;">${telefono}</small>
            </div>
        `;
    }).join('');
    
    suggestions.style.display = 'block';
}

function mostrarSugerenciasMaestros() {
    const input = document.getElementById('docenteSeleccionado').value;
    if (input.length >= 2) {
        filtrarMaestros();
    }
}

function seleccionarMaestro(nombre, telefono) {
    document.getElementById('docenteSeleccionado').value = nombre;
    document.getElementById('telefonoDocenteSeleccionado').value = telefono;
    document.getElementById('sugerenciasMaestros').style.display = 'none';
    const btnHor = document.getElementById('btnHorarioDocente');
    if (btnHor) btnHor.style.display = 'inline-block';
    generarMensajeMaestro();
}

// ============================================================
// HORARIO DEL DOCENTE (Mensajes para Docentes → botón "Horario")
// Lee la hoja "Horarios": Maestro | Dia | P1..P8  y lo muestra en
// una ventana emergente, al estilo del Historial del estudiante.
// ============================================================
async function _cargarHorariosCache() {
    if (horariosCache && Object.keys(horariosCache).length) return horariosCache;
    if (!CONFIG.urlHorarios) return null;
    try {
        const resp = await fetch(CONFIG.urlHorarios);
        const respuesta = await resp.json();
        const filas = Array.isArray(respuesta) ? respuesta
                    : (respuesta && respuesta.data && Array.isArray(respuesta.data)) ? respuesta.data
                    : [];
        const cache = {};
        filas.forEach(function (fila) {
            const maestro = (fila['Maestro'] || '').toString().trim();
            const dia = (fila['Dia'] || '').toString().trim();
            if (!maestro || !dia) return;
            if (!cache[maestro]) cache[maestro] = {};
            cache[maestro][dia] = {
                '1': fila['P1'] || null, '2': fila['P2'] || null, '3': fila['P3'] || null, '4': fila['P4'] || null,
                '5': fila['P5'] || null, '6': fila['P6'] || null, '7': fila['P7'] || null, '8': fila['P8'] || null
            };
        });
        horariosCache = cache;
        return cache;
    } catch (e) {
        console.error('Error cargando horarios:', e);
        return null;
    }
}

async function verHorarioDocente() {
    const nombre = (document.getElementById('docenteSeleccionado').value || '').trim();
    if (!nombre) { alert('⚠️ Seleccione primero un docente.'); return; }
    _mostrarModalHorario(nombre, null, true); // estado de carga
    const cache = await _cargarHorariosCache();
    if (!cache || Object.keys(cache).length === 0) { _mostrarModalHorario(nombre, null, false); return; }
    // Buscar al docente por nombre (tolerante al orden de las palabras y acentos)
    const objetivo = normalizarNombreCmp(nombre);
    let key = Object.keys(cache).find(k => normalizarNombreCmp(k) === objetivo);
    if (!key) {
        key = Object.keys(cache).find(k => {
            const a = normalizarNombreCmp(k).split(' ');
            const b = objetivo.split(' ');
            return b.length && (b.every(w => a.includes(w)) || a.every(w => b.includes(w)));
        });
    }
    _mostrarModalHorario(nombre, key ? cache[key] : null, false);
}

// Color suave y claro por curso para las celdas del horario
const _COLORES_CURSO_HORARIO = {
    '1roa': { bg: '#e0f2fe', fg: '#075985' }, // celeste
    '1rob': { bg: '#dbeafe', fg: '#1e40af' }, // azul
    '1roc': { bg: '#e0e7ff', fg: '#3730a3' }, // índigo
    '2doa': { bg: '#d6f5df', fg: '#166534' }, // verde (tono propio, no choca con el tema oscuro)
    '2dob': { bg: '#d1fae5', fg: '#047857' }, // esmeralda (texto que no choca con el tema oscuro)
    '2doc': { bg: '#ccfbf1', fg: '#115e59' }, // turquesa
    '3roa': { bg: '#cffafe', fg: '#155e75' }, // cian
    '3rob': { bg: '#bfdbfe', fg: '#1e40af' }, // azul
    '3roc': { bg: '#c7d2fe', fg: '#3730a3' }, // índigo claro
    '4toa': { bg: '#fef9c3', fg: '#854d0e' }, // amarillo
    '4tob': { bg: '#fed7aa', fg: '#9a3412' }, // naranja
    '4toc': { bg: '#fee2e2', fg: '#991b1b' }, // rojo claro
    '5toa': { bg: '#fce7f3', fg: '#9d174d' }, // rosa
    '5tob': { bg: '#f3e8ff', fg: '#6b21a8' }, // púrpura
    '5toc': { bg: '#ede9fe', fg: '#5b21b6' }, // violeta
    '6toa': { bg: '#ffedd5', fg: '#9a3412' }, // ámbar
    '6tob': { bg: '#ecfccb', fg: '#3f6212' }, // lima
    '6toc': { bg: '#fecdd3', fg: '#9f1239' }  // fucsia claro
};
function _colorCursoHorario(curso) {
    const key = String(curso || '').toLowerCase().replace(/\s+/g, '');
    return _COLORES_CURSO_HORARIO[key] || { bg: '#eef2ff', fg: '#3730a3' };
}

function _mostrarModalHorario(nombreDocente, horario, cargando) {
    const prev = document.getElementById('modalHorarioDocente');
    if (prev) prev.closest('div').remove();

    let cuerpo;
    if (cargando) {
        cuerpo = '<div style="padding:40px;text-align:center;color:#6b7280;">⏳ Cargando horario...</div>';
    } else if (!horario) {
        cuerpo = '<div style="padding:40px;text-align:center;color:#991b1b;">No se encontró el horario de este docente en la hoja "Horarios".</div>';
    } else {
        const diasLargos = { Lu: 'Lunes', Mar: 'Martes', Mi: 'Miércoles', Jue: 'Jueves', Vie: 'Viernes' };
        // Encabezado: Día + un período por columna (P1..P8 con su horario)
        const encPeriodos = PERIODOS_HORARIO.map(p => `<th style="border:1px solid #e2e8f0;padding:8px 6px;background:#0891b2;color:#fff;font-size:0.82em;white-space:nowrap;">P${p.num}<br><span style="font-weight:400;">${p.inicio}-${p.fin}</span></th>`).join('');
        // Filas: un día por fila, con el curso de cada período
        let filas = '';
        DIAS_HORARIO.forEach(d => {
            let celdas = '';
            PERIODOS_HORARIO.forEach(p => {
                const val = (horario[d] && horario[d][String(p.num)]) ? horario[d][String(p.num)] : '';
                const col = _colorCursoHorario(val);
                celdas += `<td style="border:1px solid #e2e8f0;padding:10px 6px;text-align:center;${val ? `background:${col.bg};color:${col.fg};font-weight:600;` : 'background:#f1f5f9;color:#cbd5e1;'}">${val || '—'}</td>`;
            });
            filas += `<tr>
                <td style="border:1px solid #e2e8f0;padding:10px 12px;white-space:nowrap;background:#f8fafc;font-weight:700;color:#334155;">${diasLargos[d] || d}</td>
                ${celdas}
            </tr>`;
        });
        cuerpo = `<div style="padding:24px;background:#fff;">
            <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.95em;">
                    <thead><tr><th style="border:1px solid #e2e8f0;padding:8px 12px;background:#0e7490;color:#fff;font-size:0.85em;">Día</th>${encPeriodos}</tr></thead>
                    <tbody>${filas}</tbody>
                </table>
            </div>
            <p style="margin-top:14px;color:#64748b;font-size:0.82em;">Cada celda muestra el curso asignado en ese período. "—" indica período libre.</p>
        </div>`;
    }

    const html = `
    <div id="modalHorarioDocente" class="modal" style="display:block;">
        <div class="modal-content" style="max-width:1150px;width:95%;max-height:92vh;display:flex;flex-direction:column;">
            <div class="modal-header" style="background:linear-gradient(135deg,#0891b2 0%,#0e7490 100%);color:white;flex-shrink:0;">
                <h2>📅 Horario — ${nombreDocente}</h2>
                <span class="close" onclick="cerrarModalHorario()" style="cursor:pointer;">&times;</span>
            </div>
            <div class="modal-body" style="overflow-y:auto;flex:1;background:#fff;">${cuerpo}</div>
        </div>
    </div>`;
    const cont = document.createElement('div');
    cont.innerHTML = html;
    document.body.appendChild(cont);
}

function cerrarModalHorario() {
    const modal = document.getElementById('modalHorarioDocente');
    if (modal) modal.closest('div').remove();
}

// Autocompletado de estudiantes en módulo Maestros
function filtrarEstudiantesMaestros() {
    const input = document.getElementById('estudianteSeleccionado').value.toLowerCase();
    const suggestions = document.getElementById('sugerenciasEstudiantesMaestros');
    
    if (input.length < 2) {
        suggestions.style.display = 'none';
        return;
    }
    
    const filtrados = datosEstudiantes.filter(e => {
        const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
        return nombre.includes(input);
    });
    
    if (filtrados.length === 0) {
        suggestions.style.display = 'none';
        return;
    }
    
    suggestions.innerHTML = filtrados.slice(0, 10).map(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        const curso = e.Curso || e.curso || '';
        return `
            <div style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;" 
                 class="sugerencia-item" 
                 
                 onclick="seleccionarEstudianteMaestro('${nombre.replace(/'/g, "\\'")}')">
                <strong>${nombre}</strong>
                ${curso ? `<br><small style="color:#666;">${curso}</small>` : ''}
            </div>
        `;
    }).join('');
    
    suggestions.style.display = 'block';
}

function mostrarSugerenciasEstudiantesMaestros() {
    const input = document.getElementById('estudianteSeleccionado').value;
    if (input.length >= 2) {
        filtrarEstudiantesMaestros();
    }
}

function seleccionarEstudianteMaestro(nombre) {
    document.getElementById('estudianteSeleccionado').value = nombre;
    document.getElementById('sugerenciasEstudiantesMaestros').style.display = 'none';
    generarMensajeMaestro();
}

// Plantillas de mensajes
const plantillasMensajesMaestros = {
    oficina: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

El estudiante ${nombreEstudiante} estuvo conmigo en la oficina.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    tenis: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Por hoy el/la estudiante ${nombreEstudiante} permanecerá en el aula con tenis.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    sin_correa: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Por hoy el/la estudiante ${nombreEstudiante} permanecerá en el aula sin correa.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    uniforme_ef: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Por hoy el/la estudiante ${nombreEstudiante} permanecerá en el aula con uniforme de Educación Física.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    medias_color: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Por hoy el/la estudiante ${nombreEstudiante} permanecerá en el aula con medias de color:

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    traer_correa: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Enviado al aula el/la estudiante ${nombreEstudiante} nos comunicamos con sus padres y traerán su correa.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    traer_zapatos: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Enviado al aula el/la estudiante ${nombreEstudiante} nos comunicamos con sus padres y traerán sus zapatos.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    traer_tenis: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Enviado al aula el/la estudiante ${nombreEstudiante} nos comunicamos con sus padres y traerán sus tenis.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    traer_medias: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Enviado al aula el/la estudiante ${nombreEstudiante} nos comunicamos con sus padres y traerán sus medias blancas.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    traer_uniforme: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Enviado al aula el/la estudiante ${nombreEstudiante} nos comunicamos con sus padres y traerán su uniforme correcto.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    no_comunicamos: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

Llamamos a los padres del/la estudiante ${nombreEstudiante} y no pudimos comunicarnos.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    salida: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

El/la estudiante ${nombreEstudiante} tiene salida ahora.

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`,

    otro: (nombreDocente, nombreEstudiante) => `Saludos ${nombreDocente}:

[Mensaje personalizado]

Tania Paulino
Unidad de Gestión de Convivencia
CENSA`
};

// Generar mensaje según tipo
function generarMensajeMaestro() {
    const nombreDocente = document.getElementById('docenteSeleccionado').value;
    const nombreEstudiante = document.getElementById('estudianteSeleccionado').value;
    const tipo = document.getElementById('tipoMensajeMaestro').value;
    const preview = document.getElementById('vistaPreviaMensaje');
    const content = document.getElementById('contenidoMensaje');
    const btnWhatsApp = document.getElementById('btnEnviarWhatsAppMaestro');
    const campoPersonalizado = document.getElementById('campoMensajePersonalizado');
    
    // Mostrar/ocultar campo de mensaje personalizado
    if (tipo === 'otro') {
        campoPersonalizado.style.display = 'block';
        preview.style.display = 'none';
        btnWhatsApp.disabled = true;
        
        // Agregar evento al textarea para generar vista previa
        const textarea = document.getElementById('mensajePersonalizado');
        textarea.oninput = function() {
            if (this.value.trim() && nombreDocente && nombreEstudiante) {
                const mensajePersonalizado = `Saludos ${nombreDocente}:\n\n${this.value.trim()}\n\nTania Paulino\nUnidad de Gestión de Convivencia\nCENSA`;
                content.value = mensajePersonalizado;
                preview.style.display = 'block';
                btnWhatsApp.disabled = false;
            } else {
                preview.style.display = 'none';
                btnWhatsApp.disabled = true;
            }
        };
        return;
    } else {
        campoPersonalizado.style.display = 'none';
        document.getElementById('mensajePersonalizado').value = '';
    }
    
    if (!nombreDocente || !nombreEstudiante || !tipo) {
        preview.style.display = 'none';
        btnWhatsApp.disabled = true;
        return;
    }
    
    const mensaje = plantillasMensajesMaestros[tipo](nombreDocente, nombreEstudiante);
    content.value = mensaje;
    preview.style.display = 'block';
    btnWhatsApp.disabled = false;
}

// Enviar por WhatsApp
function enviarWhatsAppMaestro() {
    const telefono = document.getElementById('telefonoDocenteSeleccionado').value;
    const mensaje = document.getElementById('contenidoMensaje').value;
    
    if (!telefono || !mensaje) {
        alert('Por favor, complete todos los campos');
        return;
    }
    
    // Limpiar número
    const numeroLimpio = telefono.replace(/[\s\-\(\)]/g, '');
    const numeroCompleto = numeroLimpio.startsWith('+') ? numeroLimpio : '+1' + numeroLimpio;
    
    // Codificar mensaje
    const mensajeCodificado = encodeURIComponent(mensaje);
    
    // Abrir WhatsApp
    const url = 'https://wa.me/' + numeroCompleto.replace('+', '') + '?text=' + mensajeCodificado;
    window.open(url, '_blank');
    
    mostrarAlerta('alertMensajeMaestro', '✅ WhatsApp abierto con el mensaje editado.', 'info');
    
    console.log('✅ WhatsApp abierto para:', numeroCompleto);
}


// ==================
// MODAL CONFIGURACIÓN
// ==================
function crearModalConfiguracion() {
    // Obtener tema actual
    const temaActual = localStorage.getItem('censaTema') || 'claro';
    const compactoActual = localStorage.getItem('censaVistaCom pacta') === 'true';
    const animacionesActual = localStorage.getItem('censaAnimaciones') !== 'false';
    
    const html = `
<div id="modalConfiguracion" class="modal" style="display:block;">
    <div class="modal-content" style="max-width:900px;">
        <div class="modal-header">
            <h2>⚙️ Configuración del Sistema</h2>
            <span class="close" onclick="closeModal('modalConfiguracion')">&times;</span>
        </div>
        <div class="modal-body">
            <div class="alert alert-success" id="alertConfig" style="display:none;"></div>
            
            <!-- PESTAÑAS DE CONFIGURACIÓN -->
            <div class="config-tabs">
                <button class="config-tab active" onclick="cambiarTabConfig('general')">
                    🎨 Apariencia
                </button>
                <button class="config-tab" onclick="cambiarTabConfig('sistema')">
                    ℹ️ Sistema
                </button>
            </div>
            
            <!-- TAB: APARIENCIA -->
            <div id="tabGeneral" class="config-tab-content active">
                <div class="config-section">
                    <h3>🌓 Tema del Sistema</h3>
                    <p style="color:#666;font-size:0.9em;margin-bottom:20px;">Personaliza la apariencia visual del sistema</p>
                    
                    <div class="theme-selector">
                        <div class="theme-option ${temaActual === 'claro' ? 'selected' : ''}" onclick="cambiarTema('claro')">
                            <div class="theme-preview theme-light">
                                <div class="preview-header"></div>
                                <div class="preview-body">
                                    <div class="preview-line"></div>
                                    <div class="preview-line short"></div>
                                </div>
                            </div>
                            <div class="theme-name">☀️ Modo Claro</div>
                            <div class="theme-check">✓</div>
                        </div>
                        
                        <div class="theme-option ${temaActual === 'oscuro' ? 'selected' : ''}" onclick="cambiarTema('oscuro')">
                            <div class="theme-preview theme-dark">
                                <div class="preview-header"></div>
                                <div class="preview-body">
                                    <div class="preview-line"></div>
                                    <div class="preview-line short"></div>
                                </div>
                            </div>
                            <div class="theme-name">🌙 Modo Oscuro</div>
                            <div class="theme-check">✓</div>
                        </div>
                    </div>
                </div>
                
                <hr style="margin:30px 0;border:none;border-top:1px solid #e5e7eb;">
                
                <div class="config-section">
                    <h3>🎯 Preferencias de Visualización</h3>
                    
                    <div class="config-option">
                        <div class="option-info">
                            <div class="option-title">Vista Compacta</div>
                            <div class="option-desc">Reduce el espaciado para mostrar más información</div>
                        </div>
                        <label class="switch">
                            <input type="checkbox" id="vistaCompacta" ${compactoActual ? 'checked' : ''} onchange="toggleVistaCompacta()">
                            <span class="slider"></span>
                        </label>
                    </div>
                    
                    <div class="config-option">
                        <div class="option-info">
                            <div class="option-title">Animaciones</div>
                            <div class="option-desc">Transiciones y efectos visuales suaves</div>
                        </div>
                        <label class="switch">
                            <input type="checkbox" id="animaciones" ${animacionesActual ? 'checked' : ''} onchange="toggleAnimaciones()">
                            <span class="slider"></span>
                        </label>
                    </div>
                </div>
            </div>
            
            <!-- TAB: SISTEMA -->
            <div id="tabSistema" class="config-tab-content">
                <div class="config-section">
                    <h3>ℹ️ Información del Sistema</h3>
                    
                    <div class="info-grid">
                        <div class="info-item">
                            <div class="info-label">Versión</div>
                            <div class="info-value">2.0.0</div>
                        </div>
                        <div class="info-item">
                            <div class="info-label">Última actualización</div>
                            <div class="info-value">Enero 2026</div>
                        </div>
                        <div class="info-item">
                            <div class="info-label">Módulos activos</div>
                            <div class="info-value">7</div>
                        </div>
                        <div class="info-item">
                            <div class="info-label">Navegador</div>
                            <div class="info-value" id="infoBrowser">-</div>
                        </div>
                    </div>
                    
                    <hr style="margin:30px 0;border:none;border-top:1px solid #e5e7eb;">
                    
                    <h3>📅 Año Escolar</h3>
                    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:20px;margin-bottom:10px;">
                        <p style="color:#374151;margin:0 0 8px 0;">Año activo actual: <strong>${ANIO_ACTIVO || '—'}</strong></p>
                        <p style="color:#6b7280;font-size:0.9em;margin:0 0 16px 0;">Al iniciar un nuevo año, el sistema pasa al año siguiente. No se borra ningún dato: el año anterior queda disponible para consulta en el selector. Luego importa el listado de estudiantes del nuevo año.</p>
                        <button type="button" class="btn btn-success" onclick="iniciarNuevoAnio()">
                            📅 Iniciar nuevo año escolar
                        </button>
                    </div>
                    
                    <hr style="margin:30px 0;border:none;border-top:1px solid #e5e7eb;">
                    
                    <h3>🗑️ Gestión de Datos</h3>
                    <div class="danger-zone">
                        <div class="danger-warning">
                            <strong>⚠️ Zona de peligro</strong>
                            <p>Estas acciones no se pueden deshacer</p>
                        </div>
                        <button class="btn btn-danger" onclick="limpiarCacheSistema()">
                            🗑️ Limpiar Caché del Sistema
                        </button>
                        <button class="btn btn-danger" onclick="resetearConfiguracion()">
                            ↺ Resetear Configuración
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>

<style>
/* PESTAÑAS */
.config-tabs {
    display: flex;
    gap: 10px;
    margin-bottom: 30px;
    border-bottom: 2px solid #e5e7eb;
}

.config-tab {
    padding: 12px 24px;
    background: none;
    border: none;
    border-bottom: 3px solid transparent;
    cursor: pointer;
    font-size: 0.95em;
    font-weight: 500;
    color: #6b7280;
    transition: all 0.3s;
}

.config-tab:hover {
    color: #059669;
    background: #f0fdf4;
}

.config-tab.active {
    color: #059669;
    border-bottom-color: #059669;
}

.config-tab-content {
    display: none;
}

.config-tab-content.active {
    display: block;
}

/* SELECTOR DE TEMA */
.theme-selector {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 20px;
    margin-top: 20px;
}

.theme-option {
    border: 3px solid #e5e7eb;
    border-radius: 12px;
    padding: 20px;
    cursor: pointer;
    transition: all 0.3s;
    position: relative;
}

.theme-option:hover {
    border-color: #059669;
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(5, 150, 105, 0.1);
}

.theme-option.selected {
    border-color: #059669;
    background: #f0fdf4;
}

.theme-preview {
    border-radius: 8px;
    overflow: hidden;
    margin-bottom: 12px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
}

.theme-light {
    background: white;
}

.theme-dark {
    background: #1f2937;
}

.preview-header {
    height: 30px;
    background: #059669;
}

.theme-dark .preview-header {
    background: #047857;
}

.preview-body {
    padding: 15px;
}

.preview-line {
    height: 8px;
    background: #e5e7eb;
    border-radius: 4px;
    margin-bottom: 8px;
}

.theme-dark .preview-line {
    background: #374151;
}

.preview-line.short {
    width: 60%;
}

.theme-name {
    font-weight: 600;
    text-align: center;
    color: #374151;
}

.theme-check {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 24px;
    height: 24px;
    background: #059669;
    color: white;
    border-radius: 50%;
    display: none;
    align-items: center;
    justify-content: center;
    font-size: 14px;
}

.theme-option.selected .theme-check {
    display: flex;
}

/* OPCIONES CON SWITCH */
.config-option {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 20px;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    margin-bottom: 15px;
}

.option-info {
    flex: 1;
}

.option-title {
    font-weight: 600;
    color: #374151;
    margin-bottom: 4px;
}

.option-desc {
    font-size: 0.85em;
    color: #6b7280;
}

/* SWITCH TOGGLE */
.switch {
    position: relative;
    display: inline-block;
    width: 50px;
    height: 26px;
}

.switch input {
    opacity: 0;
    width: 0;
    height: 0;
}

.slider {
    position: absolute;
    cursor: pointer;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: #cbd5e1;
    transition: .4s;
    border-radius: 26px;
}

.slider:before {
    position: absolute;
    content: "";
    height: 20px;
    width: 20px;
    left: 3px;
    bottom: 3px;
    background-color: white;
    transition: .4s;
    border-radius: 50%;
}

input:checked + .slider {
    background-color: #059669;
}

input:checked + .slider:before {
    transform: translateX(24px);
}

/* GRID DE URLs */
.url-grid {
    display: grid;
    gap: 20px;
}

.url-input-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.url-input-group label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 500;
    color: #374151;
}

.label-icon {
    font-size: 1.2em;
}

.url-input-group input {
    padding: 12px 16px;
    border: 2px solid #e5e7eb;
    border-radius: 8px;
    font-size: 0.9em;
    transition: all 0.3s;
}

.url-input-group input:focus {
    border-color: #059669;
    outline: none;
    box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.1);
}

/* INFO GRID */
.info-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 20px;
    margin-top: 20px;
}

.info-item {
    padding: 20px;
    background: #f9fafb;
    border-radius: 8px;
    border-left: 4px solid #059669;
}

.info-label {
    font-size: 0.85em;
    color: #6b7280;
    margin-bottom: 8px;
}

.info-value {
    font-size: 1.1em;
    font-weight: 600;
    color: #374151;
}

/* ZONA DE PELIGRO */
.danger-zone {
    padding: 20px;
    border: 2px solid #fecaca;
    border-radius: 8px;
    background: #fef2f2;
}

.danger-warning {
    margin-bottom: 20px;
}

.danger-warning strong {
    color: #dc2626;
    display: block;
    margin-bottom: 5px;
}

.danger-warning p {
    color: #991b1b;
    font-size: 0.9em;
    margin: 0;
}

.btn-danger {
    background: #dc2626;
    color: white;
    margin-right: 10px;
    margin-bottom: 10px;
}

.btn-danger:hover {
    background: #b91c1c;
}

/* MODO OSCURO */
body.dark-mode {
    background: #111827;
    color: #f3f4f6;
}

body.dark-mode .modal-content {
    background: #1f2937;
    color: #f3f4f6;
}

body.dark-mode .modal-header {
    border-bottom-color: #374151;
}

body.dark-mode .config-tab {
    color: #9ca3af;
}

body.dark-mode .config-tab:hover {
    background: #374151;
    color: #10b981;
}

body.dark-mode .config-tab.active {
    color: #10b981;
}

body.dark-mode .config-tabs {
    border-bottom-color: #374151;
}

body.dark-mode .theme-option {
    border-color: #374151;
    background: #111827;
}

body.dark-mode .theme-option:hover {
    border-color: #10b981;
}

body.dark-mode .theme-option.selected {
    background: #064e3b;
    border-color: #10b981;
}

body.dark-mode .config-option {
    border-color: #374151;
    background: #111827;
}

body.dark-mode .option-title {
    color: #f3f4f6;
}

body.dark-mode .url-input-group input {
    background: #111827;
    border-color: #374151;
    color: #f3f4f6;
}

body.dark-mode .info-item {
    background: #111827;
    border-left-color: #10b981;
}

body.dark-mode .info-value {
    color: #f3f4f6;
}

body.dark-mode .card {
    background: #1f2937;
    color: #f3f4f6;
}

body.dark-mode .modal {
    background: rgba(0, 0, 0, 0.8);
}
</style>`;

    document.getElementById('modalContainer').innerHTML = html;
    
    // Detectar navegador
    const browser = detectarNavegador();
    document.getElementById('infoBrowser').textContent = browser;
    
    // Aplicar tema actual
    aplicarTema(temaActual);
}

// Funciones de configuración
function cambiarTabConfig(tab) {
    // Desactivar todas las tabs
    document.querySelectorAll('.config-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.config-tab-content').forEach(c => c.classList.remove('active'));
    
    // Activar tab seleccionada
    event.target.classList.add('active');
    document.getElementById(`tab${tab.charAt(0).toUpperCase() + tab.slice(1)}`).classList.add('active');
}

function cambiarTema(tema) {
    localStorage.setItem('censaTema', tema);
    aplicarTema(tema);
    
    // Actualizar UI
    document.querySelectorAll('.theme-option').forEach(opt => opt.classList.remove('selected'));
    event.currentTarget.classList.add('selected');
    
    mostrarAlerta('alertConfig', `✅ Tema ${tema} activado`);
}

function aplicarTema(tema) {
    if (tema === 'oscuro') {
        document.body.classList.add('dark-mode');
        document.documentElement.classList.add('tema-oscuro-pre');
    } else {
        document.body.classList.remove('dark-mode');
        document.documentElement.classList.remove('tema-oscuro-pre');
    }
}

function toggleVistaCompacta() {
    const activo = document.getElementById('vistaCompacta').checked;
    localStorage.setItem('censaVistaCompacta', activo);
    
    if (activo) {
        document.body.classList.add('vista-compacta');
    } else {
        document.body.classList.remove('vista-compacta');
    }
    
    mostrarAlerta('alertConfig', activo ? '✅ Vista compacta activada' : '✅ Vista normal activada');
}

function toggleAnimaciones() {
    const activo = document.getElementById('animaciones').checked;
    localStorage.setItem('censaAnimaciones', activo);
    
    if (!activo) {
        document.body.classList.add('sin-animaciones');
    } else {
        document.body.classList.remove('sin-animaciones');
    }
    
    mostrarAlerta('alertConfig', activo ? '✅ Animaciones activadas' : '✅ Animaciones desactivadas');
}

function detectarNavegador() {
    const ua = navigator.userAgent;
    if (ua.indexOf('Firefox') > -1) return 'Firefox';
    if (ua.indexOf('Chrome') > -1) return 'Chrome';
    if (ua.indexOf('Safari') > -1) return 'Safari';
    if (ua.indexOf('Edge') > -1) return 'Edge';
    return 'Desconocido';
}

function probarConexiones() {
    mostrarAlerta('alertConfig', '🔍 Probando conexiones...', 'info');
    
    const urls = {
        'Incidencias': document.getElementById('urlInc').value,
        'Tardanzas': document.getElementById('urlTard').value,
        'Estudiantes': document.getElementById('urlEst').value,
        'Contactos': document.getElementById('urlCont').value,
        'Reuniones': document.getElementById('urlReun').value,
        'Notas': document.getElementById('urlNotas').value
    };
    
    let exitosas = 0;
    let total = 0;
    
    Object.entries(urls).forEach(([nombre, url]) => {
        if (url) {
            total++;
            fetch(url)
                .then(r => {
                    if (r.ok) exitosas++;
                })
                .catch(() => {})
                .finally(() => {
                    if (exitosas === total) {
                        mostrarAlerta('alertConfig', `✅ Todas las conexiones exitosas (${exitosas}/${total})`);
                    }
                });
        }
    });
    
    if (total === 0) {
        mostrarAlerta('alertConfig', '⚠️ No hay URLs configuradas', 'warning');
    }
}

function limpiarCacheSistema() {
    if (confirm('¿Estás segura de que deseas limpiar la caché? Esto no eliminará tus URLs configuradas.')) {
        // Limpiar solo cache, no configuración
        localStorage.removeItem('censaCacheEstudiantes');
        localStorage.removeItem('censaCacheIncidencias');
        localStorage.removeItem('censaCacheTardanzas');
        mostrarAlerta('alertConfig', '✅ Caché limpiada. Recarga la página para aplicar cambios.');
    }
}

function resetearConfiguracion() {
    if (confirm('¿Estás segura? Esto eliminará TODAS las URLs y configuraciones. Esta acción NO se puede deshacer.')) {
        if (confirm('⚠️ ÚLTIMA ADVERTENCIA: Se perderán todas las URLs configuradas. ¿Continuar?')) {
            localStorage.clear();
            mostrarAlerta('alertConfig', '✅ Configuración reseteada. Recarga la página.');
            setTimeout(() => location.reload(), 2000);
        }
    }
}

function guardarConfig(e) {
    e.preventDefault();
    CONFIG.urlIncidencias = document.getElementById('urlInc').value;
    CONFIG.urlTardanzas = document.getElementById('urlTard').value;
    CONFIG.urlContactos = document.getElementById('urlCont').value;
    CONFIG.urlEstudiantes = document.getElementById('urlEst').value;
    CONFIG.urlReuniones = document.getElementById('urlReun').value;
    CONFIG.urlNotasRapidas = document.getElementById('urlNotas').value;
    CONFIG.urlNotificaciones = document.getElementById('urlNotificaciones').value;
    CONFIG.urlMaestros = document.getElementById('urlMaestros').value;
    CONFIG.urlHorarios = document.getElementById('urlHorarios').value;
    
    // Actualizar también las variables globales
    urlNotasRapidas = CONFIG.urlNotasRapidas;
    urlNotificaciones = CONFIG.urlNotificaciones;
    
    localStorage.setItem('censaConfig', JSON.stringify(CONFIG));
    mostrarAlerta('alertConfig', '✅ Configuración guardada correctamente');
    
    // Inicializar sistema de notas si se configuró la URL
    if (CONFIG.urlNotasRapidas && typeof inicializarSistemaNotas === 'function') {
        inicializarSistemaNotas();
    }
    
    // Inicializar sistema de notificaciones si se configuró la URL
    if (CONFIG.urlNotificaciones && typeof inicializarSistemaNotificaciones === 'function') {
        inicializarSistemaNotificaciones();
    }
}

function restaurarURLsPredeterminadas() {
    if (!confirm('¿Estás segura de restaurar las URLs del código?\n\nEsto reemplazará las URLs actuales con las URLs predeterminadas del sistema.')) {
        return;
    }
    
    // Restaurar URLs del código
    CONFIG = { ...CONFIG_PREDETERMINADO };
    
    // Actualizar campos del formulario
    document.getElementById('urlInc').value = CONFIG.urlIncidencias;
    document.getElementById('urlTard').value = CONFIG.urlTardanzas;
    document.getElementById('urlCont').value = CONFIG.urlContactos;
    document.getElementById('urlEst').value = CONFIG.urlEstudiantes;
    document.getElementById('urlReun').value = CONFIG.urlReuniones;
    document.getElementById('urlNotas').value = CONFIG.urlNotasRapidas;
    document.getElementById('urlMaestros').value = CONFIG.urlMaestros;
    document.getElementById('urlHorarios').value = CONFIG.urlHorarios || '';
    
    // Guardar en localStorage
    localStorage.setItem('censaConfig', JSON.stringify(CONFIG));
    
    // Actualizar variable global de notas
    urlNotasRapidas = CONFIG.urlNotasRapidas;
    
    mostrarAlerta('alertConfig', '✅ URLs restauradas a las predeterminadas del código. Por favor, recarga la página para aplicar los cambios.', 'success');
    
    console.log('✅ URLs restauradas:', CONFIG);
}


// ==================
// MODAL REPORTES
// ==================
function crearModalReportes() {
    const html = `
<div id="modalReportes" class="modal" style="display:block;">
    <div class="modal-content">
        <div class="modal-header">
            <h2>📊 Reportes y Estadísticas</h2>
            <span class="close" onclick="closeModal('modalReportes')">&times;</span>
        </div>
        <div class="modal-body">
            <h3>Estadísticas Generales</h3>
            <div class="stats-grid">
                <div class="stat-card" style="background:linear-gradient(135deg,#fef2f2,#fee2e2);color:white;border-radius:12px;">
                    <h4 style="color:#dc2626;margin:0 0 8px;">🚨 Incidencias</h4>
                    <div class="number" id="statIncidencias" style="color:#dc2626;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#fffbeb,#fef3c7);color:white;border-radius:12px;">
                    <h4 style="color:#d97706;margin:0 0 8px;">⏰ Tardanzas</h4>
                    <div class="number" id="statTardanzas" style="color:#d97706;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#eff6ff,#dbeafe);color:white;border-radius:12px;">
                    <h4 style="color:#1e3a5f;margin:0 0 8px;">🎓 Estudiantes</h4>
                    <div class="number" id="statEstudiantes" style="color:#1e3a5f;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#f0fdf4,#dcfce7);color:white;border-radius:12px;">
                    <h4 style="color:#059669;margin:0 0 8px;">📞 Contactos</h4>
                    <div class="number" id="statContactos" style="color:#059669;font-size:2em;font-weight:700;">0</div>
                </div>
                <div class="stat-card" style="background:linear-gradient(135deg,#faf5ff,#ede9fe);color:white;border-radius:12px;">
                    <h4 style="color:#7c3aed;margin:0 0 8px;">🏠 Familias</h4>
                    <div class="number" id="statFamilias" style="color:#7c3aed;font-size:2em;font-weight:700;">0</div>
                </div>
            </div>
            
            <hr style="margin:40px 0;">
            
            <!-- HISTORIAL DE CONDUCTAS POR MES -->
            <div style="margin-top:40px;">
                <h3>📅 Historial de Conductas por Mes</h3>
                
                <!-- Selector de mes -->
                <div id="mesSelectorContainer" style="display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap;">
                    <!-- Se generan dinámicamente con JavaScript -->
                </div>
                
                <!-- Grid compacto de estadísticas del mes seleccionado -->
                <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(150px, 1fr));gap:12px;">
                    <div style="padding:15px;border-radius:8px;text-align:center;border:2px solid #e0e0e0;background:linear-gradient(135deg, #fee2e2 0%, #fecaca 100%);">
                        <h5 style="font-size:0.85em;margin-bottom:8px;color:#4b5563;font-weight:600;">Agresión Física</h5>
                        <div style="font-size:1.8em;font-weight:bold;color:#1f2937;" id="historialAgresionFisica">0</div>
                    </div>
                    <div style="padding:15px;border-radius:8px;text-align:center;border:2px solid #e0e0e0;background:linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);">
                        <h5 style="font-size:0.85em;margin-bottom:8px;color:#4b5563;font-weight:600;">Agresión Verbal</h5>
                        <div style="font-size:1.8em;font-weight:bold;color:#1f2937;" id="historialAgresionVerbal">0</div>
                    </div>
                    <div style="padding:15px;border-radius:8px;text-align:center;border:2px solid #e0e0e0;background:linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%);">
                        <h5 style="font-size:0.85em;margin-bottom:8px;color:#4b5563;font-weight:600;">Bullying</h5>
                        <div style="font-size:1.8em;font-weight:bold;color:#1f2937;" id="historialBullying">0</div>
                    </div>
                    <div style="padding:15px;border-radius:8px;text-align:center;border:2px solid #e0e0e0;background:linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%);">
                        <h5 style="font-size:0.85em;margin-bottom:8px;color:#4b5563;font-weight:600;">Cyber Bullying</h5>
                        <div style="font-size:1.8em;font-weight:bold;color:#1f2937;" id="historialCyberBullying">0</div>
                    </div>
                </div>
            </div>
            
            <hr style="margin:40px 0;">
            
            <!-- SECCIÓN: INCIDENCIAS POR CURSO -->
            <h3>📊 Incidencias por Curso</h3>
            <p style="color:#666;font-size:0.9em;margin-bottom:6px;">
                Comparativa de faltas por curso. La columna <strong>Estudiantes afectados</strong> indica 
                cuántos alumnos distintos tienen al menos una incidencia — un curso con más estudiantes 
                afectados requiere intervención más urgente que uno con muchas faltas de un solo alumno.
            </p>
            
            <!-- Filtros -->
            <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:20px;margin-top:16px;">
                <div>
                    <label style="font-size:0.82em;font-weight:600;color:#555;display:block;margin-bottom:4px;">Período</label>
                    <select id="filtroPeriodoCurso" onchange="renderGraficoCursos()" style="padding:8px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:0.9em;">
                        <option value="todo">Todo el año</option>
                        <option value="mes">Mes actual</option>
                        <option value="trimestre">Últimos 3 meses</option>
                    </select>
                </div>
                <div>
                    <label style="font-size:0.82em;font-weight:600;color:#555;display:block;margin-bottom:4px;">Ordenar por</label>
                    <select id="filtroOrdenCurso" onchange="renderGraficoCursos()" style="padding:8px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:0.9em;">
                        <option value="total">Total de faltas</option>
                        <option value="afectados">Estudiantes afectados</option>
                        <option value="nombre">Nombre del curso</option>
                    </select>
                </div>
            </div>
            
            <!-- Tarjetas de resumen rápido -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:24px;">
                <div style="background:linear-gradient(135deg,#dcfce7,#bbf7d0);border-radius:10px;padding:14px;text-align:center;">
                    <div style="font-size:0.78em;color:#166534;font-weight:600;margin-bottom:4px;">FALTAS LEVES</div>
                    <div style="font-size:2em;font-weight:800;color:#15803d;" id="resumenLeves">0</div>
                </div>
                <div style="background:linear-gradient(135deg,#fef9c3,#fef08a);border-radius:10px;padding:14px;text-align:center;">
                    <div style="font-size:0.78em;color:#854d0e;font-weight:600;margin-bottom:4px;">FALTAS GRAVES</div>
                    <div style="font-size:2em;font-weight:800;color:#92400e;" id="resumenGraves">0</div>
                </div>
                <div style="background:linear-gradient(135deg,#fee2e2,#fecaca);border-radius:10px;padding:14px;text-align:center;">
                    <div style="font-size:0.78em;color:#991b1b;font-weight:600;margin-bottom:4px;">FALTAS MUY GRAVES</div>
                    <div style="font-size:2em;font-weight:800;color:#b91c1c;" id="resumenMuyGraves">0</div>
                </div>
                <div style="background:linear-gradient(135deg,#ede9fe,#ddd6fe);border-radius:10px;padding:14px;text-align:center;">
                    <div style="font-size:0.78em;color:#5b21b6;font-weight:600;margin-bottom:4px;">ESTUDIANTES AFECTADOS</div>
                    <div style="font-size:2em;font-weight:800;color:#6d28d9;" id="resumenAfectados">0</div>
                </div>
                <div style="background:linear-gradient(135deg,#e0f2fe,#bae6fd);border-radius:10px;padding:14px;text-align:center;">
                    <div style="font-size:0.78em;color:#075985;font-weight:600;margin-bottom:4px;">CURSO MÁS AFECTADO</div>
                    <div style="font-size:1.3em;font-weight:800;color:#0369a1;" id="resumenCursoTop">—</div>
                </div>
            </div>
            
            <!-- Gráfico de barras -->
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:20px;overflow-x:auto;margin-bottom:24px;">
                <div id="graficoCursosContainer" style="min-width:600px;">
                    <p style="text-align:center;color:#9ca3af;padding:40px;">Cargando gráfico...</p>
                </div>
            </div>
            
            <!-- Tabla detallada -->
            <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:0.88em;" id="tablaCursos">
                    <thead>
                        <tr style="background:#1e3a5f;color:white;">
                            <th style="padding:10px 14px;text-align:left;border-radius:8px 0 0 0;">Curso</th>
                            <th style="padding:10px 14px;text-align:center;background:#15803d;">🟢 Leves</th>
                            <th style="padding:10px 14px;text-align:center;background:#92400e;">🟡 Graves</th>
                            <th style="padding:10px 14px;text-align:center;background:#b91c1c;">🔴 Muy Graves</th>
                            <th style="padding:10px 14px;text-align:center;background:#1e3a5f;">Total Faltas</th>
                            <th style="padding:10px 14px;text-align:center;background:#5b21b6;">Estudiantes Afectados</th>
                            <th style="padding:10px 14px;text-align:center;background:#1e3a5f;border-radius:0 8px 0 0;">Índice de Riesgo</th>
                        </tr>
                    </thead>
                    <tbody id="tablaCursosBody">
                        <tr><td colspan="7" style="text-align:center;padding:30px;color:#9ca3af;">Cargando datos...</td></tr>
                    </tbody>
                </table>
            </div>
            <p style="font-size:0.78em;color:#9ca3af;margin-top:8px;">
                * El <strong>Índice de Riesgo</strong> (0–100%) combina tres factores con igual peso: <strong>Gravedad</strong> (qué tan graves son las faltas en promedio), <strong>Cobertura</strong> (qué % del curso tiene incidencias) y <strong>Reincidencia</strong> (faltas promedio por alumno afectado). El curso con mayor riesgo marca 100% y los demás se escalan proporcionalmente.
            </p>
        </div>
    </div>
</div>`;
    document.getElementById('modalContainer').innerHTML = html;
    
    // Cargar datos desde Google Sheets y actualizar estadísticas
    cargarDatosYActualizarEstadisticas();
    
    // Inicializar autocompletado de búsqueda
    setTimeout(() => {
    }, 200);
}

// Actualizar estadísticas de conductas — ahora solo genera el historial de meses
function actualizarEstadisticasConductas() {
    generarHistorialMeses();
}

// Devuelve los meses del año escolar divididos en dos períodos a partir de "YYYY-YYYY".
// periodo1: Agosto–Diciembre (y1) · periodo2: Enero–Junio (y2)
function mesesAnioEscolar(anioStr) {
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
                   'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    let y1, y2;
    const m = String(anioStr || '').match(/(\d{4})\s*-\s*(\d{4})/);
    if (m) { y1 = parseInt(m[1], 10); y2 = parseInt(m[2], 10); }
    else {
        const hoy = new Date();
        if (hoy.getMonth() >= 7) { y1 = hoy.getFullYear(); y2 = y1 + 1; }
        else { y2 = hoy.getFullYear(); y1 = y2 - 1; }
    }
    const periodo1 = [];
    for (let mi = 7; mi <= 11; mi++) periodo1.push({ nombre: meses[mi] + ' ' + y1, mes: mi, año: y1 }); // Ago–Dic
    const periodo2 = [];
    for (let mi = 0; mi <= 5; mi++) periodo2.push({ nombre: meses[mi] + ' ' + y2, mes: mi, año: y2 });   // Ene–Jun
    return { periodo1, periodo2 };
}

// Genera el historial con TODOS los meses del año escolar activo, en dos períodos
function generarHistorialMeses() {
    const mesSelectorContainer = document.getElementById('mesSelectorContainer');
    if (!mesSelectorContainer) return;

    const { periodo1, periodo2 } = mesesAnioEscolar(ANIO_ACTIVO);
    const todos = periodo1.concat(periodo2);

    // Por defecto: el mes actual si está dentro del año escolar; si no, el más reciente (junio)
    const ahora = new Date();
    const sel = todos.find(x => x.mes === ahora.getMonth() && x.año === ahora.getFullYear()) || todos[todos.length - 1];

    const botones = (lista) => lista.map(m => `
        <button class="btn ${(sel && m.mes === sel.mes && m.año === sel.año) ? 'btn-primary' : 'btn-secondary'}"
                onclick="mostrarEstadisticasMes(${m.mes}, ${m.año})"
                data-mes="${m.mes}" data-año="${m.año}"
                style="padding:10px 20px;border-radius:8px;font-size:0.9em;font-weight:600;">
            ${m.nombre}
        </button>`).join('');

    mesSelectorContainer.innerHTML = `
        <div style="width:100%;">
            <div style="font-size:0.82em;font-weight:700;color:#1e3a5f;margin-bottom:8px;">1.er período · Agosto a Diciembre</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">${botones(periodo1)}</div>
        </div>
        <div style="width:100%;margin-top:16px;">
            <div style="font-size:0.82em;font-weight:700;color:#1e3a5f;margin-bottom:8px;">2.º período · Enero a Junio</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">${botones(periodo2)}</div>
        </div>`;

    if (sel) mostrarEstadisticasMes(sel.mes, sel.año);
}

// Función para mostrar estadísticas de un mes específico
function mostrarEstadisticasMes(mes, año) {
    // Filtrar incidencias del mes seleccionado
    const incidenciasMes = datosIncidencias.filter(i => {
        const fechaInc = new Date(i['Fecha y Hora'] || i.fecha || '');
        return fechaInc.getMonth() === mes && fechaInc.getFullYear() === año;
    });
    
    // Contar conductas
    const agresionFisica = incidenciasMes.filter(i => 
        (i['Tipo de Conducta'] || i['tipo de conducta'] || i['tipoConducta'] || '') === 'Agresión física'
    ).length;
    
    const agresionVerbal = incidenciasMes.filter(i => 
        (i['Tipo de Conducta'] || i['tipo de conducta'] || i['tipoConducta'] || '') === 'Agresión verbal'
    ).length;
    
    const bullying = incidenciasMes.filter(i => 
        (i['Tipo de Conducta'] || i['tipo de conducta'] || i['tipoConducta'] || '') === 'Bullying'
    ).length;
    
    const cyberBullying = incidenciasMes.filter(i => {
        const _tc = (i['Tipo de Conducta'] || i['tipo de conducta'] || i['tipoConducta'] || '');
        return _tc === 'Cyber bullying' || _tc === 'Cyberbullying';
    }).length;
    
    // Actualizar interfaz
    const elemFisica = document.getElementById('historialAgresionFisica');
    const elemVerbal = document.getElementById('historialAgresionVerbal');
    const elemBullying = document.getElementById('historialBullying');
    const elemCyber = document.getElementById('historialCyberBullying');
    
    if (elemFisica) elemFisica.textContent = agresionFisica;
    if (elemVerbal) elemVerbal.textContent = agresionVerbal;
    if (elemBullying) elemBullying.textContent = bullying;
    if (elemCyber) elemCyber.textContent = cyberBullying;
    
    // Actualizar clase activa de botones
    const botones = document.querySelectorAll('#mesSelectorContainer button');
    botones.forEach(btn => {
        const btnMes = parseInt(btn.getAttribute('data-mes'));
        const btnAño = parseInt(btn.getAttribute('data-año'));
        if (btnMes === mes && btnAño === año) {
            btn.className = 'btn btn-primary';
        } else {
            btn.className = 'btn btn-secondary';
        }
    });
}

// Nueva función para cargar datos y actualizar estadísticas
async function cargarDatosYActualizarEstadisticas() {
    // Cargar datos desde Google Sheets si están configuradas las URLs
    const promesas = [];
    
    if (CONFIG.urlIncidencias) {
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias).then(datos => {
                if (datos && datos.length > 0) {
                    datosIncidencias = datos;
                }
            })
        );
    }
    
    if (CONFIG.urlTardanzas) {
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas).then(datos => {
                if (datos && datos.length > 0) {
                    datosTardanzas = datos;
                }
            })
        );
    }
    
    if (CONFIG.urlEstudiantes) {
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes).then(datos => {
                if (datos && datos.length > 0) {
                    datosEstudiantes = datos;
                }
            })
        );
    }
    
    if (CONFIG.urlContactos) {
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlContactos).then(datos => {
                if (datos && datos.length > 0) {
                    datosContactos = datos;
                }
            })
        );
    }
    
    if (CONFIG.urlReuniones) {
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlReuniones).then(datos => {
                if (datos && datos.length > 0) {
                    datosReuniones = datos;
                }
            })
        );
    }
    
    // Esperar a que se carguen todos los datos
    await Promise.all(promesas);
    
    // Actualizar estadísticas en la interfaz
    const statIncidencias = document.getElementById('statIncidencias');
    const statTardanzas = document.getElementById('statTardanzas');
    const statEstudiantes = document.getElementById('statEstudiantes');
    const statContactos = document.getElementById('statContactos');
    
    if (statIncidencias) statIncidencias.textContent = datosIncidencias.length;
    if (statTardanzas) statTardanzas.textContent = datosTardanzas.length;
    if (statEstudiantes) statEstudiantes.textContent = datosEstudiantes.length;
    if (statContactos) statContactos.textContent = datosContactos.length;

    // Calcular familias usando el campo 'Apellido Familiar' de Google Sheets
    const statFamilias = document.getElementById('statFamilias');
    if (statFamilias) {
        const familias = new Set(
            datosEstudiantes
                .map(e => (e['Apellido Familiar'] || '').trim().toLowerCase())
                .filter(f => f !== '')
        );
        statFamilias.textContent = familias.size;
    }
    
    // Actualizar estadísticas de conductas graves usando la función dedicada
    actualizarEstadisticasConductas();
    
    // Actualizar gráfico de incidencias por curso
    renderGraficoCursos();
    
    // Actualizar datalist de estudiantes
    actualizarDatalistsEstudiantes();
}

function generarReporte() {
    const curso = document.getElementById('cursoReporte').value;
    const contenedor = document.getElementById('contenidoReporte');
    
    if (!curso) {
        contenedor.innerHTML = '<div class="alert alert-info" style="display:block;">Seleccione un curso</div>';
        return;
    }
    
    const incCurso = datosIncidencias.filter(i => (i['Curso'] || i.curso) === curso);
    const tardCurso = datosTardanzas.filter(t => (t['Curso'] || t.curso) === curso);
    const estCurso = datosEstudiantes.filter(e => (e['Curso'] || e.curso) === curso);
    
    contenedor.innerHTML = `
        <div class="config-section">
            <h3>Reporte: ${curso}</h3>
            <div class="stats-grid">
                <div class="stat-card">
                    <h4>Estudiantes</h4>
                    <div class="number">${estCurso.length}</div>
                </div>
                <div class="stat-card">
                    <h4>Incidencias</h4>
                    <div class="number">${incCurso.length}</div>
                </div>
                <div class="stat-card">
                    <h4>Tardanzas</h4>
                    <div class="number">${tardCurso.length}</div>
                </div>
            </div>
            <h4>Desglose de Incidencias:</h4>
            <ul style="line-height:2;">
                <li>Leves: ${incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Leve').length}</li>
                <li>Graves: ${incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Grave').length}</li>
                <li>Muy Graves: ${incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Muy Grave').length}</li>
            </ul>
            <button class="btn btn-success" onclick="exportarReporteCursoPDF()" style="margin-top:20px;">
                📄 Exportar Reporte a PDF
            </button>
        </div>
    `;
}

function generarReporteEstudiante() {
    const estudiante = document.getElementById('estudianteReporte').value;
    const contenedor = document.getElementById('contenidoReporte');

    if (!estudiante) {
        contenedor.innerHTML = '<div class="alert alert-info" style="display:block;">Escriba el nombre de un estudiante</div>';
        return;
    }

    // Buscar el estudiante (compatibilidad de nombres)
    const infoEstudiante = datosEstudiantes.find(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        return nombre.toLowerCase() === estudiante.toLowerCase();
    });

    if (!infoEstudiante) {
        contenedor.innerHTML = '<div class="alert alert-info" style="display:block;">Estudiante no encontrado en el sistema</div>';
        return;
    }

    // El reporte individual fue reemplazado: ahora se abre directamente el Historial Completo
    contenedor.innerHTML = '';
    const nombreCanonico = infoEstudiante['Nombre Completo'] || infoEstudiante.nombre || estudiante;
    abrirHistorialEstudiante(nombreCanonico);
}

function exportarReporteEstudiante(estudiante) {
    // Filtrar datos del estudiante
    const incEstudiante = datosIncidencias.filter(i => i.estudiante.toLowerCase() === estudiante.toLowerCase());
    const tardEstudiante = datosTardanzas.filter(t => t.estudiante.toLowerCase() === estudiante.toLowerCase());
    const contactoEstudiante = datosContactos.filter(c => normalizarNombreCmp(c['Nombre Estudiante'] || c.estudiante || '') === normalizarNombreCmp(estudiante));
    
    const wb = XLSX.utils.book_new();
    
    if (incEstudiante.length > 0) {
        const ws = XLSX.utils.json_to_sheet(incEstudiante);
        XLSX.utils.book_append_sheet(wb, ws, "Incidencias");
    }
    
    if (tardEstudiante.length > 0) {
        const ws = XLSX.utils.json_to_sheet(tardEstudiante);
        XLSX.utils.book_append_sheet(wb, ws, "Tardanzas");
    }
    
    if (contactoEstudiante.length > 0) {
        const ws = XLSX.utils.json_to_sheet(contactoEstudiante);
        XLSX.utils.book_append_sheet(wb, ws, "Contacto");
    }
    
    const nombreArchivo = estudiante.replace(/ /g, '_');
    XLSX.writeFile(wb, `Reporte_${nombreArchivo}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

function exportarTodo() {
    const wb = XLSX.utils.book_new();
    if (datosIncidencias.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosIncidencias);
        XLSX.utils.book_append_sheet(wb, ws, "Incidencias");
    }
    if (datosTardanzas.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosTardanzas);
        XLSX.utils.book_append_sheet(wb, ws, "Tardanzas");
    }
    if (datosContactos.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosContactos);
        XLSX.utils.book_append_sheet(wb, ws, "Contactos");
    }
    if (datosEstudiantes.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosEstudiantes);
        XLSX.utils.book_append_sheet(wb, ws, "Estudiantes");
    }
    XLSX.writeFile(wb, `Reporte_Completo_CENSA_${new Date().toISOString().split('T')[0]}.xlsx`);
}


// ==========================================
// HISTORIAL COMPLETO DEL ESTUDIANTE
// ==========================================

function abrirHistorialEstudiante(nombreEstudiante) {
    // Buscar información del estudiante
    const estudiante = datosEstudiantes.find(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        return normalizarNombreCmp(nombre) === normalizarNombreCmp(nombreEstudiante);
    });
    
    if (!estudiante) {
        alert('Estudiante no encontrado');
        return;
    }
    
    const nombre = estudiante['Nombre Completo'] || estudiante.nombre || '';
    const curso = estudiante['Curso'] || estudiante.curso || '';
    
    // Recopilar toda la información
    const incidencias = datosIncidencias.filter(i => {
        const nom = i['Nombre Estudiante'] || i.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const tardanzas = datosTardanzas.filter(t => {
        const nom = t['Nombre Estudiante'] || t.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const reuniones = datosReuniones.filter(r => {
        if (!esAnioActivo(r)) return false;  // solo reuniones del año activo
        const nom = r['Nombre Estudiante'] || r.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const contacto = datosContactos.find(c => {
        const nom = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    // Citaciones a padres de este estudiante
    const citacionesEst = (typeof datosCitaciones !== 'undefined' && Array.isArray(datosCitaciones))
        ? datosCitaciones.filter(c => {
            if (!esAnioActivo(c)) return false;  // solo citaciones del año activo
            const nom = c['Estudiante'] || c['Nombre Estudiante'] || c.estudiante || '';
            return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
        })
        : [];
    
    // Contar incidencias por tipo
    const incidenciasLeves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Leve';
    }).length;
    
    const incidenciasGraves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Grave';
    }).length;
    
    const incidenciasMuyGraves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Muy Grave';
    }).length;
    
    // Total de tardanzas (todas)
    const tardanzasTotales = tardanzas.length;
    
    // Determinar estado basado en todas las tardanzas y faltas graves/muy graves
    const faltasGravesYMuyGraves = incidenciasGraves + incidenciasMuyGraves;
    let estadoColor = '#059669';
    let estadoTexto = 'Normal';
    let estadoIcono = '✅';
    
    if (faltasGravesYMuyGraves >= 3 || tardanzasTotales >= 10) {
        estadoColor = '#dc2626';
        estadoTexto = 'Requiere Atención Urgente';
        estadoIcono = '🚨';
    } else if (faltasGravesYMuyGraves >= 1 || tardanzasTotales >= 5) {
        estadoColor = '#f59e0b';
        estadoTexto = 'Requiere Atención';
        estadoIcono = '⚠️';
    }
    
    // Generar HTML de contactos
    let htmlContactos = '';
    if (contacto) {
        const nombrePadre = contacto['Nombre Padre'] || contacto.nombrePadre || '';
        const telPadre = contacto['Contacto Padre'] || contacto.telPadre || '';
        const nombreMadre = contacto['Nombre Madre'] || contacto.nombreMadre || '';
        const telMadre = contacto['Contacto Madre'] || contacto.telMadre || '';
        const telEmergencia = contacto['Contacto Emergencia'] || contacto.telEmergencia || '';
        
        if (nombrePadre && telPadre) {
            htmlContactos += `
                <div style="background:#f8f9fa;padding:15px;border-radius:8px;">
                    <h4 style="color:#333;margin-bottom:8px;">👨 Padre</h4>
                    <p style="margin-bottom:10px;">${nombrePadre}<br>☎️ ${telPadre}</p>
                    <button class="btn btn-success" style="background:#25D366;padding:8px 15px;font-size:0.9em;" onclick="abrirWhatsApp('${telPadre}', 'Saludos,\\n\\n')">💬 WhatsApp</button>
                </div>
            `;
        }
        
        if (nombreMadre && telMadre) {
            htmlContactos += `
                <div style="background:#f8f9fa;padding:15px;border-radius:8px;">
                    <h4 style="color:#333;margin-bottom:8px;">👩 Madre</h4>
                    <p style="margin-bottom:10px;">${nombreMadre}<br>☎️ ${telMadre}</p>
                    <button class="btn btn-success" style="background:#25D366;padding:8px 15px;font-size:0.9em;" onclick="abrirWhatsApp('${telMadre}', 'Saludos,\\n\\n')">💬 WhatsApp</button>
                </div>
            `;
        }
        
        if (telEmergencia) {
            htmlContactos += `
                <div style="background:#f8f9fa;padding:15px;border-radius:8px;">
                    <h4 style="color:#333;margin-bottom:8px;">🚨 Emergencia</h4>
                    <p style="margin-bottom:10px;">☎️ ${telEmergencia}</p>
                    <button class="btn btn-success" style="background:#25D366;padding:8px 15px;font-size:0.9em;" onclick="abrirWhatsApp('${telEmergencia}', 'Saludos,\\n\\n')">💬 WhatsApp</button>
                </div>
            `;
        }
    }
    
    if (!htmlContactos) {
        htmlContactos = '<p style="color:#f59e0b;font-style:italic;">⚠️ Sin contactos registrados</p>';
    }
    
    // Generar línea de tiempo combinando todo
    let eventos = [];
    
    incidencias.forEach(inc => {
        eventos.push({
            fecha: new Date(inc['Fecha y Hora'] || inc['Fecha'] || inc.fecha || ''),
            tipo: 'incidencia',
            titulo: inc['Tipo de Conducta'] || inc.tipoConducta || 'Incidencia',
            descripcion: inc['Descripción'] || inc.descripcion || '',
            gravedad: inc['Tipo'] || inc['Tipo de falta'] || inc['Tipo de Falta'] || inc.tipoFalta || inc.tipo || 'Sin clasificar',
            docente: inc['Docente'] || inc['Docente que Reporta'] || inc.docenteReporta || inc.docente || 'No especificado'
        });
    });
    
    tardanzas.forEach(tard => {
        eventos.push({
            fecha: new Date(tard['Fecha'] || tard.fecha || ''),
            tipo: 'tardanza',
            titulo: 'Tardanza',
            descripcion: 'Llegada tardía',
            motivo: tard['Motivo'] || tard.motivo || ''
        });
    });
    
    reuniones.forEach(reun => {
        eventos.push({
            fecha: new Date(reun['Fecha y Hora'] || reun['Fecha'] || reun.fecha || ''),
            tipo: 'reunion',
            titulo: 'Reunión con Padres',
            descripcion: reun['Motivo'] || reun.motivo || '',
            asistio: leerAsistio(reun) ? 'Sí' : 'No',
            acuerdos: reun['Acuerdos Establecidos'] || reun['Acuerdos'] || reun.acuerdos || ''
        });
    });
    
    // Ordenar por fecha (más reciente primero)
    eventos.sort((a, b) => b.fecha - a.fecha);
    
    // Generar HTML de línea de tiempo
    let htmlTimeline = '';
    if (eventos.length === 0) {
        htmlTimeline = '<p style="color:#999;text-align:center;padding:40px;">No hay eventos registrados</p>';
    } else {
        eventos.slice(0, 15).forEach(evento => {
            const fechaTexto = (evento.fecha && !isNaN(evento.fecha)) ? evento.fecha.toLocaleDateString('es-DO', { year: 'numeric', month: 'long', day: 'numeric' }) : 'Sin fecha';
            const horaTexto = evento.fecha.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
            
            let iconoTipo = '';
            let colorBorde = '';
            let labelTipo = '';
            let detalles = '';
            
            if (evento.tipo === 'incidencia') {
                iconoTipo = '📋';
                colorBorde = evento.gravedad === 'Grave' || evento.gravedad === 'Muy Grave' ? '#dc2626' : '#f59e0b';
                labelTipo = `<span style="background:#fee2e2;color:#991b1b;padding:4px 10px;border-radius:4px;font-size:0.85em;font-weight:600;">📋 Incidencia</span>`;
                detalles = `
                    <strong>${evento.titulo}</strong><br>
                    ${evento.descripcion}<br>
                    <span style="color:#666;font-size:0.9em;">Tipo de Falta: ${evento.gravedad} | Docente: ${evento.docente}</span>
                `;
            } else if (evento.tipo === 'tardanza') {
                iconoTipo = '⏰';
                colorBorde = '#f59e0b';
                labelTipo = `<span style="background:#fef3c7;color:#92400e;padding:4px 10px;border-radius:4px;font-size:0.85em;font-weight:600;">⏰ Tardanza</span>`;
                detalles = `<strong>${evento.titulo}</strong><br>${evento.descripcion}${evento.motivo ? '<br><span style="color:#666;font-size:0.9em;">Motivo: ' + evento.motivo + '</span>' : ''}`;
            } else {
                iconoTipo = '🤝';
                colorBorde = '#3b82f6';
                labelTipo = `<span style="background:#dbeafe;color:#1e40af;padding:4px 10px;border-radius:4px;font-size:0.85em;font-weight:600;">🤝 Reunión</span>`;
                detalles = `
                    <strong>${evento.titulo}</strong><br>
                    ${evento.descripcion}<br>
                    <span style="color:#666;font-size:0.9em;">Asistió: ${evento.asistio === 'Sí' ? '✅ Sí' : '❌ No'}</span>
                    ${evento.acuerdos ? '<br><span style="color:#666;font-size:0.9em;">Acuerdos: ' + evento.acuerdos + '</span>' : ''}
                `;
            }
            
            htmlTimeline += `
                <div style="position:relative;margin-bottom:25px;background:#f8f9fa;padding:15px;border-radius:8px;border-left:4px solid ${colorBorde};">
                    <div style="color:#666;font-size:0.85em;margin-bottom:8px;">${fechaTexto} - ${horaTexto}</div>
                    ${labelTipo}
                    <div style="margin-top:10px;color:#333;line-height:1.6;">${detalles}</div>
                </div>
            `;
        });
        
        if (eventos.length > 15) {
            htmlTimeline += `<p style="text-align:center;color:#666;font-style:italic;">Mostrando los 15 eventos más recientes de ${eventos.length} totales</p>`;
        }
    }
    
    // Construir sección de citaciones a padres
    let htmlCitaciones = '';
    if (!citacionesEst || citacionesEst.length === 0) {
        htmlCitaciones = '<p style="color:#999;font-style:italic;">Sin citaciones registradas</p>';
    } else {
        htmlCitaciones = citacionesEst.map(c => {
            const fecha = formatearFechaCorta(c['Fecha de la cita'] || c['Fecha de citación'] || '');
            const motivo = c['Motivo'] || '';
            const asist = c['Asistencia'] || 'Pendiente';
            const cumpl = c['Cumplimiento'] || 'Sin revisar';
            const acuerdos = c['Acuerdos'] || '';
            const excusa = c['Excusa'] || '';
            const cAsist = (typeof colorAsistencia === 'function') ? colorAsistencia(asist) : '#f59e0b';
            const cCumpl = (typeof colorCumplimiento === 'function') ? colorCumplimiento(cumpl) : '#6b7280';
            return `
                <div style="background:#f8f9fa;border-left:4px solid ${cAsist};border-radius:8px;padding:12px 15px;margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
                        <strong style="color:#333;">${motivo}</strong>
                        <span style="color:#666;font-size:0.9em;">${fecha ? '🗓️ ' + fecha : ''}</span>
                    </div>
                    <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
                        <span style="background:${cAsist};color:white;padding:2px 10px;border-radius:12px;font-size:0.8em;">${asist}</span>
                        <span style="background:${cCumpl};color:white;padding:2px 10px;border-radius:12px;font-size:0.8em;">${cumpl}</span>
                    </div>
                    ${excusa ? `<div style="margin-top:4px;color:#666;font-size:0.9em;"><strong>Excusa:</strong> ${excusa}</div>` : ''}
                </div>`;
        }).join('');
    }
    
    // Crear modal
    const modalHTML = `
<div id="modalHistorialEstudiante" class="modal" style="display:block;">
    <div class="modal-content" style="max-width:1000px;max-height:90vh;display:flex;flex-direction:column;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;flex-shrink:0;">
            <h2>👤 ${nombre}</h2>
            <span class="close" onclick="cerrarHistorialEstudiante()">&times;</span>
        </div>
        <div style="background:linear-gradient(135deg, #000000 0%, #1a1a1a 100%);color:white;padding:0 25px 25px 25px;flex-shrink:0;">
            <p style="font-size:1.1em;opacity:0.9;">${curso}</p>
            <div id="condicionalHistorialArea">${htmlCondicionalEncabezadoInner(nombre, curso)}</div>
        </div>
        <div class="modal-body" style="overflow-y:auto;flex:1;max-height:calc(90vh - 180px);">
            
            <!-- RESUMEN GENERAL -->
            <h3 style="color:#333;margin-bottom:15px;padding-bottom:10px;border-bottom:2px solid #e0e0e0;display:flex;align-items:center;gap:10px;">
                📊 Resumen General
            </h3>
            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:15px;margin-bottom:30px;">
                <div class="resumen-card" style="background:#fef2f2;border-left:4px solid #dc2626;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${incidencias.length}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Incidencias Totales</div>
                </div>
                <div class="resumen-card" style="background:#fffbeb;border-left:4px solid #f59e0b;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${tardanzasTotales}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Tardanzas Totales</div>
                </div>
                <div class="resumen-card" style="background:#eff6ff;border-left:4px solid #3b82f6;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${reuniones.length}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Reuniones con Padres</div>
                </div>
                <div class="resumen-card" style="background:#f0fdf4;border-left:4px solid #22c55e;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${incidenciasLeves}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Faltas Leves</div>
                </div>
                <div class="resumen-card" style="background:#fff7ed;border-left:4px solid #f97316;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${incidenciasGraves}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Faltas Graves</div>
                </div>
                <div class="resumen-card" style="background:#fef2f2;border-left:4px solid #dc2626;padding:20px;border-radius:8px;">
                    <div style="font-size:2em;font-weight:bold;color:#333;">${incidenciasMuyGraves}</div>
                    <div style="color:#666;font-size:0.9em;margin-top:5px;">Faltas Muy Graves</div>
                </div>
            </div>
            
            <!-- ESTADO DEL ESTUDIANTE -->
            <div class="resumen-card" style="background:${estadoColor === '#dc2626' ? '#fef2f2' : estadoColor === '#f59e0b' ? '#fffbeb' : '#f0fdf4'};border-left:4px solid ${estadoColor};padding:20px;border-radius:8px;margin-bottom:30px;text-align:center;">
                <div style="font-size:2.5em;font-weight:bold;color:#333;">${estadoIcono}</div>
                <div style="color:#666;font-size:1.1em;margin-top:5px;font-weight:600;">${estadoTexto}</div>
            </div>
            
            <!-- CONTACTOS -->
            <h3 style="color:#333;margin-bottom:15px;padding-bottom:10px;border-bottom:2px solid #e0e0e0;display:flex;align-items:center;gap:10px;">
                📞 Información de Contacto
            </h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(250px, 1fr));gap:15px;margin-bottom:30px;">
                ${htmlContactos}
            </div>
            
            <!-- CITACIONES A PADRES -->
            <h3 style="color:#333;margin-bottom:15px;padding-bottom:10px;border-bottom:2px solid #e0e0e0;display:flex;align-items:center;gap:10px;">
                📨 Citaciones a Padres
            </h3>
            <div style="margin-bottom:30px;">
                ${htmlCitaciones}
            </div>
            
            <!-- LÍNEA DE TIEMPO -->
            <h3 style="color:#333;margin-bottom:15px;padding-bottom:10px;border-bottom:2px solid #e0e0e0;display:flex;align-items:center;gap:10px;">
                📅 Línea de Tiempo (Últimos eventos)
            </h3>
            <div style="position:relative;padding-left:40px;">
                <div style="position:absolute;left:15px;top:0;bottom:0;width:2px;background:#e0e0e0;"></div>
                ${htmlTimeline}
            </div>
            
            <!-- COMPARATIVA POR AÑO ESCOLAR -->
            <h3 style="color:#333;margin-top:30px;margin-bottom:15px;padding-bottom:10px;border-bottom:2px solid #e0e0e0;display:flex;align-items:center;gap:10px;">
                📈 Comparativa por Año Escolar
            </h3>
            <div id="comparativaAnualContent" style="margin-bottom:10px;">
                <p style="text-align:center;color:#9ca3af;padding:24px;">⏳ Cargando comparativa por año...</p>
            </div>
            
            <!-- BOTÓN EXPORTAR -->
            <div style="margin-top:30px;text-align:center;">
                <button class="btn btn-success" onclick="exportarHistorialPDF('${nombre.replace(/'/g, "\\'")}')">📄 Exportar Historial Completo a PDF</button>
            </div>
            
        </div>
    </div>
</div>`;
    
    // Anexar sin re-serializar el contenedor (innerHTML += destruiría los event listeners
    // del autocompletado de la sección Reportes y Estadísticas que también vive aquí).
    document.getElementById('modalContainer').insertAdjacentHTML('beforeend', modalHTML);

    // Comparativa de comportamiento por año escolar (carga asíncrona al final del historial)
    renderComparativaAnual(nombre);
}

// ===== Comparativa de comportamiento por año escolar (historial del estudiante) =====
// Caché del último estudiante consultado, para que el PDF reutilice lo ya cargado.
let _comparativaAnualCache = { nombre: null, datos: null };

// Trae los registros del estudiante de TODOS los años y devuelve el conteo por año.
// Normaliza un nombre para comparar sin importar el orden (Apellido, Nombre vs
// Nombre Apellido), acentos, comas o espacios. Convierte el nombre en sus
// palabras en minúscula, sin acentos, ordenadas alfabéticamente.
function normalizarNombreCmp(nombre) {
    return String(nombre || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[.,;:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean)
        .sort()
        .join(' ');
}

async function obtenerComparativaAnual(nombreEstudiante) {
    const nombreLC = (nombreEstudiante || '').toLowerCase();
    const nombreNorm = normalizarNombreCmp(nombreEstudiante);
    if (_comparativaAnualCache.nombre === nombreLC && _comparativaAnualCache.datos) {
        return _comparativaAnualCache.datos;
    }

    const anios = (ANIOS_DISPONIBLES && ANIOS_DISPONIBLES.length)
        ? ANIOS_DISPONIBLES.slice()
        : (ANIO_ACTIVO ? [ANIO_ACTIVO] : []);
    if (!anios.length) return [];

    // Ordenar cronológicamente por el año de inicio (ej. "2025-2026" -> 2025)
    anios.sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));

    const tipoDe = (i) => (i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '');
    const nombreDe = (r) => (r['Nombre Estudiante'] || r.estudiante || '');

    const datos = await Promise.all(anios.map(async (anio) => {
        let inc = [], tar = [];
        if (CONFIG.urlIncidencias) {
            inc = await cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias + '&anio=' + encodeURIComponent(anio)) || [];
        }
        if (CONFIG.urlTardanzas) {
            tar = await cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas + '&anio=' + encodeURIComponent(anio)) || [];
        }
        const incEst = inc.filter(i => normalizarNombreCmp(nombreDe(i)) === nombreNorm);
        const tarEst = tar.filter(t => normalizarNombreCmp(nombreDe(t)) === nombreNorm);
        return {
            anio,
            leves:     incEst.filter(i => tipoDe(i) === 'Leve').length,
            graves:    incEst.filter(i => tipoDe(i) === 'Grave').length,
            muyGraves: incEst.filter(i => tipoDe(i) === 'Muy Grave').length,
            tardanzas: tarEst.length
        };
    }));

    _comparativaAnualCache = { nombre: nombreLC, datos };
    return datos;
}

async function renderComparativaAnual(nombreEstudiante) {
    const cont = document.getElementById('comparativaAnualContent');
    if (!cont) return;
    try {
        const datos = await obtenerComparativaAnual(nombreEstudiante);
        if (!datos.length) {
            cont.innerHTML = '<p style="text-align:center;color:#9ca3af;padding:24px;">No hay años escolares configurados para comparar.</p>';
            return;
        }
        cont.innerHTML = construirGraficoComparativa(datos);
    } catch (e) {
        console.error('Error al cargar comparativa anual:', e);
        cont.innerHTML = '<p style="text-align:center;color:#dc3545;padding:24px;">No se pudo cargar la comparativa por año. Intenta recargar el historial.</p>';
    }
}

function construirGraficoComparativa(datos) {
    const esOscuro  = document.body.classList.contains('dark-mode');
    const cText     = esOscuro ? '#e2e8f0' : '#374151';
    const cTextSoft = esOscuro ? '#94a3b8' : '#6b7280';
    const cGrid     = esOscuro ? '#334155' : '#e5e7eb';
    const cAxis     = esOscuro ? '#475569' : '#9ca3af';
    const cPanel    = esOscuro ? '#0f172a' : '#f8fafc';

    const series = [
        { key: 'leves',     label: 'Leves',      color: '#22c55e' },
        { key: 'graves',    label: 'Graves',     color: '#f97316' },
        { key: 'muyGraves', label: 'Muy Graves', color: '#dc2626' },
        { key: 'tardanzas', label: 'Tardanzas',  color: '#f59e0b' }
    ];

    const totalGlobal = datos.reduce((s, d) => s + d.leves + d.graves + d.muyGraves + d.tardanzas, 0);
    if (totalGlobal === 0) {
        return '<p style="text-align:center;color:' + cTextSoft + ';padding:30px;">Este estudiante no tiene incidencias ni tardanzas registradas en ningún año escolar.</p>';
    }

    // ---- Texto de tendencia: compara los dos últimos años CON registros ----
    const conDatos = datos.filter(d => (d.leves + d.graves + d.muyGraves + d.tardanzas) > 0);
    let trendHTML = '';
    if (conDatos.length >= 2) {
        const ult  = conDatos[conDatos.length - 1];
        const prev = conDatos[conDatos.length - 2];
        const fUlt  = ult.leves + ult.graves + ult.muyGraves;
        const fPrev = prev.leves + prev.graves + prev.muyGraves;
        const diff = fUlt - fPrev;
        const enCurso = (ult.anio === ANIO_ACTIVO) ? ' (año en curso, aún incompleto)' : '';
        let icono, color, texto;
        if (diff < 0)      { icono = '▼'; color = '#16a34a'; texto = 'Mejoría: las faltas bajaron de ' + fPrev + ' a ' + fUlt; }
        else if (diff > 0) { icono = '▲'; color = '#dc2626'; texto = 'Atención: las faltas subieron de ' + fPrev + ' a ' + fUlt; }
        else               { icono = '='; color = cTextSoft; texto = 'Las faltas se mantuvieron en ' + fUlt; }
        trendHTML =
            '<div style="background:' + cPanel + ';border-left:4px solid ' + color + ';padding:12px 16px;border-radius:8px;margin-bottom:18px;">' +
                '<span style="color:' + color + ';font-weight:700;font-size:1.1em;margin-right:6px;">' + icono + '</span>' +
                '<span style="color:' + cText + ';font-weight:600;">' + texto + '</span>' +
                '<span style="color:' + cTextSoft + ';"> en ' + ult.anio + ' respecto a ' + prev.anio + enCurso + '.</span>' +
            '</div>';
    } else {
        trendHTML = '<div style="background:' + cPanel + ';border-left:4px solid ' + cAxis + ';padding:12px 16px;border-radius:8px;margin-bottom:18px;color:' + cTextSoft + ';">Aún no hay otro año escolar con registros para comparar.</div>';
    }

    // ---- Gráfico de barras agrupadas (SVG, compatible con modo claro/oscuro) ----
    const W = 720, H = 360;
    const padL = 44, padR = 16, padT = 24, padB = 64;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const nGroups = datos.length;
    const groupW = plotW / nGroups;
    const innerPad = groupW * 0.14;
    const barGap = 4;
    const barsAreaW = groupW - innerPad * 2;
    const barW = Math.max(6, (barsAreaW - barGap * (series.length - 1)) / series.length);

    const maxVal = Math.max(1, ...datos.flatMap(d => series.map(s => d[s.key])));
    const steps = 4;
    const yTop = Math.max(steps, Math.ceil(maxVal / steps) * steps);
    const yToPix = (v) => padT + plotH - (v / yTop) * plotH;

    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;font-family:inherit;display:block;">';

    // Líneas guía y etiquetas del eje Y
    for (let i = 0; i <= steps; i++) {
        const val = Math.round(yTop * i / steps);
        const y = yToPix(val);
        svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="' + cGrid + '" stroke-width="1"/>';
        svg += '<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="' + cTextSoft + '">' + val + '</text>';
    }

    // Grupos de barras por año
    datos.forEach((d, gi) => {
        const gx = padL + gi * groupW;
        series.forEach((s, si) => {
            const v = d[s.key];
            const bx = gx + innerPad + si * (barW + barGap);
            const by = yToPix(v);
            const bh = (padT + plotH) - by;
            if (v > 0) {
                svg += '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + s.color + '"/>';
                svg += '<text x="' + (bx + barW / 2).toFixed(1) + '" y="' + (by - 4).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + cText + '">' + v + '</text>';
            }
        });
        const etiqueta = d.anio + (d.anio === ANIO_ACTIVO ? ' • en curso' : '');
        svg += '<text x="' + (gx + groupW / 2).toFixed(1) + '" y="' + (padT + plotH + 20) + '" text-anchor="middle" font-size="12" font-weight="600" fill="' + cText + '">' + etiqueta + '</text>';
    });

    // Eje X
    svg += '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '" stroke="' + cAxis + '" stroke-width="1.5"/>';

    // Leyenda
    const legendY = H - 22;
    let lx = padL;
    series.forEach(s => {
        svg += '<rect x="' + lx + '" y="' + (legendY - 10) + '" width="12" height="12" rx="2" fill="' + s.color + '"/>';
        svg += '<text x="' + (lx + 17) + '" y="' + legendY + '" font-size="12" fill="' + cTextSoft + '">' + s.label + '</text>';
        lx += 17 + s.label.length * 7 + 20;
    });

    svg += '</svg>';
    return trendHTML + '<div style="overflow-x:auto;">' + svg + '</div>';
}

// Dibuja la comparativa por año escolar de forma nativa (vectorial) en el PDF.
function dibujarGraficoComparativaPDF(doc, datos, yPos) {
    // Salto de página si no cabe la sección completa (~85mm)
    if (yPos > 190) { doc.addPage(); yPos = 20; }

    // Título de sección
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('COMPARATIVA POR AÑO ESCOLAR', 14, yPos);
    yPos += 6;

    const series = [
        { key: 'leves',     label: 'Leves',      color: [34, 197, 94] },
        { key: 'graves',    label: 'Graves',     color: [249, 115, 22] },
        { key: 'muyGraves', label: 'Muy Graves', color: [220, 38, 38] },
        { key: 'tardanzas', label: 'Tardanzas',  color: [245, 158, 11] }
    ];

    const totalGlobal = (datos || []).reduce((s, d) => s + d.leves + d.graves + d.muyGraves + d.tardanzas, 0);
    if (!datos || !datos.length || totalGlobal === 0) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('Sin incidencias ni tardanzas registradas en ningún año escolar.', 14, yPos);
        doc.setTextColor(0, 0, 0);
        return yPos + 8;
    }

    // Texto de tendencia (compara los dos últimos años con registros)
    const conDatos = datos.filter(d => (d.leves + d.graves + d.muyGraves + d.tardanzas) > 0);
    doc.setFontSize(9);
    if (conDatos.length >= 2) {
        const ult = conDatos[conDatos.length - 1];
        const prev = conDatos[conDatos.length - 2];
        const fUlt = ult.leves + ult.graves + ult.muyGraves;
        const fPrev = prev.leves + prev.graves + prev.muyGraves;
        const diff = fUlt - fPrev;
        let color, texto;
        if (diff < 0)      { color = [22, 163, 74];  texto = `Mejoría: las faltas bajaron de ${fPrev} a ${fUlt}`; }
        else if (diff > 0) { color = [220, 38, 38];  texto = `Atención: las faltas subieron de ${fPrev} a ${fUlt}`; }
        else               { color = [100, 100, 100]; texto = `Las faltas se mantuvieron en ${fUlt}`; }
        const enCurso = (ult.anio === ANIO_ACTIVO) ? ' (año en curso, aún incompleto)' : '';
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(color[0], color[1], color[2]);
        const lineas = doc.splitTextToSize(`${texto} en ${ult.anio} respecto a ${prev.anio}${enCurso}.`, 182);
        doc.text(lineas, 14, yPos);
        yPos += lineas.length * 5 + 1;
    } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('Aún no hay otro año escolar con registros para comparar.', 14, yPos);
        yPos += 6;
    }

    // Área del gráfico
    const plotLeft = 22, plotRight = 196;
    const plotW = plotRight - plotLeft;
    const plotTop = yPos + 2;
    const plotH = 50;
    const plotBottom = plotTop + plotH;

    const maxVal = Math.max(1, ...datos.flatMap(d => series.map(s => d[s.key])));
    const steps = 4;
    const yTop = Math.max(steps, Math.ceil(maxVal / steps) * steps);

    // Líneas guía + etiquetas del eje Y
    doc.setDrawColor(225, 225, 225);
    doc.setLineWidth(0.2);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    for (let i = 0; i <= steps; i++) {
        const val = Math.round(yTop * i / steps);
        const yy = plotBottom - (val / yTop) * plotH;
        doc.line(plotLeft, yy, plotRight, yy);
        doc.text(String(val), plotLeft - 2, yy + 1, { align: 'right' });
    }

    // Barras agrupadas
    const nGroups = datos.length;
    const groupW = plotW / nGroups;
    const innerPad = groupW * 0.14;
    const barGap = 1.5;
    const barsAreaW = groupW - innerPad * 2;
    const barW = Math.max(2, (barsAreaW - barGap * (series.length - 1)) / series.length);

    datos.forEach((d, gi) => {
        const gx = plotLeft + gi * groupW;
        series.forEach((s, si) => {
            const v = d[s.key];
            if (v > 0) {
                const bh = (v / yTop) * plotH;
                const bx = gx + innerPad + si * (barW + barGap);
                const by = plotBottom - bh;
                doc.setFillColor(s.color[0], s.color[1], s.color[2]);
                doc.rect(bx, by, barW, bh, 'F');
                doc.setFontSize(6);
                doc.setTextColor(60, 60, 60);
                doc.text(String(v), bx + barW / 2, by - 1, { align: 'center' });
            }
        });
        doc.setFontSize(8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(40, 40, 40);
        const etiqueta = d.anio + (d.anio === ANIO_ACTIVO ? ' (en curso)' : '');
        doc.text(etiqueta, gx + groupW / 2, plotBottom + 5, { align: 'center' });
    });

    // Eje X
    doc.setDrawColor(150, 150, 150);
    doc.setLineWidth(0.3);
    doc.line(plotLeft, plotBottom, plotRight, plotBottom);

    yPos = plotBottom + 10;

    // Leyenda
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    let lx = plotLeft;
    series.forEach(s => {
        doc.setFillColor(s.color[0], s.color[1], s.color[2]);
        doc.rect(lx, yPos - 3, 4, 4, 'F');
        doc.setTextColor(60, 60, 60);
        doc.text(s.label, lx + 6, yPos);
        lx += 6 + s.label.length * 1.9 + 8;
    });
    yPos += 8;

    doc.setTextColor(0, 0, 0);
    return yPos;
}

// Dibuja la comparativa por año escolar de forma nativa en el PDF (mismo estilo del resto).
function dibujarComparativaAnualPDF(doc, datos, yPos) {
    const totalGlobal = datos.reduce((s, d) => s + d.leves + d.graves + d.muyGraves + d.tardanzas, 0);

    // Reservar espacio: si el bloque no cabe en la página, pasar a una nueva
    const espacioNecesario = (totalGlobal === 0) ? 24 : 92;
    if (yPos > 277 - espacioNecesario) {
        doc.addPage();
        yPos = 20;
    }

    // Encabezado de sección
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('COMPARATIVA POR AÑO ESCOLAR', 14, yPos);
    yPos += 6;
    doc.setTextColor(0, 0, 0);

    if (totalGlobal === 0) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('Sin incidencias ni tardanzas registradas en ningún año escolar.', 14, yPos);
        doc.setTextColor(0, 0, 0);
        return yPos + 6;
    }

    // Texto de tendencia (compara los dos últimos años con registros)
    const conDatos = datos.filter(d => (d.leves + d.graves + d.muyGraves + d.tardanzas) > 0);
    if (conDatos.length >= 2) {
        const ult = conDatos[conDatos.length - 1];
        const prev = conDatos[conDatos.length - 2];
        const fUlt = ult.leves + ult.graves + ult.muyGraves;
        const fPrev = prev.leves + prev.graves + prev.muyGraves;
        const diff = fUlt - fPrev;
        const enCurso = (ult.anio === ANIO_ACTIVO) ? ' (en curso, aún incompleto)' : '';
        let texto, rgb;
        if (diff < 0)      { rgb = [22, 163, 74];  texto = 'Mejoría: las faltas bajaron de ' + fPrev + ' a ' + fUlt + ' en ' + ult.anio + ' respecto a ' + prev.anio + enCurso + '.'; }
        else if (diff > 0) { rgb = [220, 38, 38];  texto = 'Atención: las faltas subieron de ' + fPrev + ' a ' + fUlt + ' en ' + ult.anio + ' respecto a ' + prev.anio + enCurso + '.'; }
        else               { rgb = [90, 90, 90];   texto = 'Las faltas se mantuvieron en ' + fUlt + ' en ' + ult.anio + ' respecto a ' + prev.anio + enCurso + '.'; }
        doc.setFontSize(9);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(rgb[0], rgb[1], rgb[2]);
        const lineas = doc.splitTextToSize(texto, 182);
        doc.text(lineas, 14, yPos);
        yPos += lineas.length * 4 + 3;
        doc.setTextColor(0, 0, 0);
    } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('Aún no hay otro año escolar con registros para comparar.', 14, yPos);
        yPos += 6;
        doc.setTextColor(0, 0, 0);
    }

    // Gráfico de barras agrupadas (nativo, mismos colores que en pantalla)
    const series = [
        { key: 'leves',     label: 'Leves',      rgb: [34, 197, 94] },
        { key: 'graves',    label: 'Graves',     rgb: [249, 115, 22] },
        { key: 'muyGraves', label: 'Muy Graves', rgb: [220, 38, 38] },
        { key: 'tardanzas', label: 'Tardanzas',  rgb: [245, 158, 11] }
    ];
    const axisX = 24, rightX = 196;
    const plotW = rightX - axisX;
    const topY = yPos + 2;
    const plotH = 48;
    const baseY = topY + plotH;

    const maxVal = Math.max(1, ...datos.flatMap(d => series.map(s => d[s.key])));
    const steps = 4;
    const yTop = Math.max(steps, Math.ceil(maxVal / steps) * steps);

    // Líneas guía + etiquetas del eje Y
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    for (let i = 0; i <= steps; i++) {
        const val = Math.round(yTop * i / steps);
        const gy = baseY - (val / yTop) * plotH;
        doc.setDrawColor(226, 228, 232);
        doc.setLineWidth(0.2);
        doc.line(axisX, gy, rightX, gy);
        doc.setTextColor(120, 120, 120);
        doc.text(String(val), axisX - 2, gy + 1.4, { align: 'right' });
    }

    // Barras por año
    const nGroups = datos.length;
    const groupW = plotW / nGroups;
    const innerPad = groupW * 0.14;
    const barGap = 1.5;
    const barsAreaW = groupW - innerPad * 2;
    const barW = Math.max(2, (barsAreaW - barGap * (series.length - 1)) / series.length);

    datos.forEach((d, gi) => {
        const gx = axisX + gi * groupW;
        series.forEach((s, si) => {
            const v = d[s.key];
            if (v > 0) {
                const bh = (v / yTop) * plotH;
                const bx = gx + innerPad + si * (barW + barGap);
                const by = baseY - bh;
                doc.setFillColor(s.rgb[0], s.rgb[1], s.rgb[2]);
                doc.rect(bx, by, barW, bh, 'F');
                doc.setTextColor(70, 70, 70);
                doc.setFontSize(6);
                doc.text(String(v), bx + barW / 2, by - 1, { align: 'center' });
            }
        });
        doc.setTextColor(40, 40, 40);
        doc.setFontSize(7);
        doc.setFont('helvetica', 'bold');
        const etq = d.anio + (d.anio === ANIO_ACTIVO ? ' (en curso)' : '');
        doc.text(etq, gx + groupW / 2, baseY + 4, { align: 'center' });
        doc.setFont('helvetica', 'normal');
    });

    // Eje X
    doc.setDrawColor(150, 150, 150);
    doc.setLineWidth(0.3);
    doc.line(axisX, baseY, rightX, baseY);

    // Leyenda
    let ly = baseY + 9, lx = axisX;
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    series.forEach(s => {
        doc.setFillColor(s.rgb[0], s.rgb[1], s.rgb[2]);
        doc.rect(lx, ly - 2.5, 3, 3, 'F');
        doc.setTextColor(80, 80, 80);
        doc.text(s.label, lx + 4.5, ly);
        lx += 4.5 + doc.getTextWidth(s.label) + 6;
    });

    doc.setTextColor(0, 0, 0);
    return ly + 6;
}

// ============================================================
// MÓDULO: ESTUDIANTES CONDICIONALES (por año escolar)
// Hoja "Condicionales": Año Escolar | Nombre Estudiante | Curso | Motivo |
// Faltas de referencia | Fecha registro | Estado (Vigente/Levantado/Incumplido) |
// Observaciones | Registrado por
// ============================================================
let datosCondicionales = [];

// Aviso breve con el cuadro propio del sistema (cabecera verde, botón Aceptar)
function avisoCondicional(mensaje, titulo = 'Aviso') {
    if (typeof mostrarModalConfirmacion === 'function') {
        mostrarModalConfirmacion(titulo, mensaje, false, null, 'Aceptar');
    } else {
        alert(mensaje);
    }
}

async function recargarCondicionales() {
    if (!CONFIG.urlCondicionales) return;
    try {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlCondicionales);
        datosCondicionales = Array.isArray(datos) ? datos : [];
    } catch (e) {
        console.error('Error al cargar condicionales:', e);
    }
}

// ¿El registro pertenece al año escolar activo? (rows sin año se incluyen por compatibilidad)
function esAnioActivo(c) {
    const a = String(c['Año Escolar'] || c['Ano Escolar'] || c.anio || '').trim();
    return a === '' || a === String(ANIO_ACTIVO || '');
}

// Devuelve el registro condicional VIGENTE del estudiante en el año activo, o null
function esCondicional(nombreEstudiante) {
    if (!Array.isArray(datosCondicionales)) return null;
    const nLC = (nombreEstudiante || '').toLowerCase().trim();
    return datosCondicionales.find(c => {
        const nom = (c['Nombre Estudiante'] || c.estudiante || '').toLowerCase().trim();
        const estado = (c['Estado'] || c.estado || 'Vigente');
        return nom === nLC && estado === 'Vigente' && esAnioActivo(c);
    }) || null;
}

// Devuelve el registro condicional más relevante del estudiante en el año activo
// (prioriza Vigente, luego Incumplido, luego el último), o null
function condicionalDe(nombreEstudiante) {
    if (!Array.isArray(datosCondicionales)) return null;
    const nLC = (nombreEstudiante || '').toLowerCase().trim();
    const regs = datosCondicionales.filter(c => (c['Nombre Estudiante'] || c.estudiante || '').toLowerCase().trim() === nLC && esAnioActivo(c));
    if (!regs.length) return null;
    return regs.find(c => (c['Estado'] || c.estado || 'Vigente') === 'Vigente')
        || regs.find(c => (c['Estado'] || c.estado) === 'Incumplido')
        || regs[regs.length - 1];
}

// Insignia + botón para el encabezado del historial (contenido interno, sin el div contenedor)
function htmlCondicionalEncabezadoInner(nombre, curso) {
    const nEsc = (nombre || '').replace(/'/g, "\\'");
    const cEsc = (curso || '').replace(/'/g, "\\'");
    const cond = condicionalDe(nombre);
    const estado = cond ? (cond['Estado'] || cond.estado || 'Vigente') : null;
    if (estado === 'Vigente') {
        return `<div style="margin-top:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                    <span style="background:#f59e0b;color:#1a1a1a;font-weight:700;padding:6px 14px;border-radius:20px;font-size:0.95em;">⚠️ CONDICIONAL</span>
                    <button class="btn" style="background:rgba(255,255,255,0.2);color:white;border:1px solid rgba(255,255,255,0.5);padding:6px 14px;font-size:0.85em;" onclick="levantarCondicionalDesde('${nEsc}')">Levantar condición</button>
                    <button class="btn" style="background:rgba(220,38,38,0.85);color:white;border:1px solid rgba(255,255,255,0.4);padding:6px 14px;font-size:0.85em;" onclick="marcarIncumplidoDesde('${nEsc}')">Marcar incumplido</button>
                </div>`;
    }
    if (estado === 'Incumplido') {
        return `<div style="margin-top:12px;"><span style="background:#dc2626;color:white;font-weight:700;padding:6px 14px;border-radius:20px;font-size:0.95em;">⚠️ CONDICIONAL · INCUMPLIDO</span></div>`;
    }
    if (estado === 'Levantado') {
        return `<div style="margin-top:12px;"><span style="background:#16a34a;color:white;font-weight:700;padding:6px 14px;border-radius:20px;font-size:0.95em;">✓ Condición levantada</span></div>`;
    }
    return `<div style="margin-top:12px;">
                <button class="btn" style="background:rgba(255,255,255,0.2);color:white;border:1px solid rgba(255,255,255,0.5);padding:6px 14px;font-size:0.9em;" onclick="abrirMarcarCondicional('${nEsc}','${cEsc}')">⚠️ Marcar como condicional</button>
            </div>`;
}

// Fila del listado de estudiantes (con celda de estado/acción condicional)
function filaEstudianteHTML(e) {
    const nombre = e['Nombre Completo'] || e.nombre || '-';
    const curso = e['Curso'] || e.curso || '-';
    const nEsc = nombre.replace(/'/g, "\\'");
    const cEsc = (curso === '-' ? '' : curso).replace(/'/g, "\\'");
    const cond = condicionalDe(nombre);
    const estado = cond ? (cond['Estado'] || cond.estado || 'Vigente') : null;
    let estadoCell;
    if (estado === 'Vigente') {
        estadoCell = `<span style="background:#f59e0b;color:#1a1a1a;font-weight:700;padding:3px 10px;border-radius:12px;font-size:0.8em;white-space:nowrap;">⚠️ Condicional</span>`;
    } else if (estado === 'Incumplido') {
        estadoCell = `<span style="background:#dc2626;color:white;font-weight:700;padding:3px 10px;border-radius:12px;font-size:0.8em;white-space:nowrap;">Incumplido</span>`;
    } else if (estado === 'Levantado') {
        estadoCell = `<span style="background:#16a34a;color:white;font-weight:700;padding:3px 10px;border-radius:12px;font-size:0.8em;white-space:nowrap;">Levantado</span>`;
    } else {
        estadoCell = `<button class="btn btn-primary" style="padding:4px 12px;font-size:0.8em;margin:0;white-space:nowrap;" onclick="abrirMarcarCondicional('${nEsc}','${cEsc}')">Marcar condicional</button>`;
    }
    return `
        <tr>
            <td><strong>${nombre}</strong></td>
            <td>${curso}</td>
            <td>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    ${estadoCell}
                    <button class="btn" style="padding:4px 12px;font-size:0.8em;margin:0;white-space:nowrap;background:#0891b2;color:#fff;border:none;border-radius:8px;cursor:pointer;" onclick="abrirHistorialEstudiante('${nEsc}')">📋 Ver Historial</button>
                </div>
            </td>
        </tr>`;
}

// Abre el formulario para marcar a un estudiante como condicional
function abrirMarcarCondicional(nombreEstudiante, cursoEstudiante) {
    let curso = cursoEstudiante || '';
    if (!curso) {
        const est = datosEstudiantes.find(e => (e['Nombre Completo'] || e.nombre || '').toLowerCase() === (nombreEstudiante || '').toLowerCase());
        curso = est ? (est['Curso'] || est.curso || '') : '';
    }
    if (esCondicional(nombreEstudiante)) {
        avisoCondicional('Este estudiante ya está marcado como condicional en el año activo.');
        return;
    }
    const hoy = new Date().toLocaleDateString('es-DO');
    const existente = document.getElementById('modalMarcarCondicional');
    if (existente) existente.remove();

    const overlay = document.createElement('div');
    overlay.id = 'modalMarcarCondicional';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:3000;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:560px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>⚠️ Marcar como Condicional</h2>
            <span class="close" onclick="cerrarMarcarCondicional()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <p style="margin-bottom:6px;"><strong>Estudiante:</strong> ${nombreEstudiante}</p>
            <p style="margin-bottom:16px;color:#666;"><strong>Curso:</strong> ${curso || '-'} &nbsp;·&nbsp; <strong>Año:</strong> ${ANIO_ACTIVO || '-'}</p>
            <form id="formCondicional" onsubmit="guardarCondicional(event)">
                <input type="hidden" id="condNombre" value="${nombreEstudiante.replace(/"/g, '&quot;')}">
                <input type="hidden" id="condCurso" value="${(curso || '').replace(/"/g, '&quot;')}">
                <div class="form-group">
                    <label>Motivo *</label>
                    <textarea id="condMotivo" required rows="3" placeholder="Ej: Reincidencia en faltas graves durante el año anterior..." style="width:100%;"></textarea>
                </div>
                <div class="form-group">
                    <label>Faltas de referencia (año anterior)</label>
                    <textarea id="condFaltasRef" rows="2" placeholder="Cargando resumen del año anterior..." style="width:100%;"></textarea>
                </div>
                <div class="form-group">
                    <label>Observaciones</label>
                    <textarea id="condObs" rows="2" style="width:100%;"></textarea>
                </div>
                <div class="form-group">
                    <label>Fecha de registro</label>
                    <input type="text" id="condFecha" value="${hoy}" style="width:100%;">
                </div>
                <div style="display:flex;gap:10px;margin-top:10px;">
                    <button type="submit" class="btn btn-primary">💾 Guardar</button>
                    <button type="button" class="btn btn-secondary" onclick="cerrarMarcarCondicional()">Cancelar</button>
                </div>
            </form>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    // Autollenar "faltas de referencia" desde el historial del año anterior
    prefillFaltasReferencia(nombreEstudiante);
}

function cerrarMarcarCondicional() {
    const m = document.getElementById('modalMarcarCondicional');
    if (m) m.remove();
}

// Rellena el resumen del año anterior usando la comparativa por año ya existente
async function prefillFaltasReferencia(nombre) {
    try {
        const datos = await obtenerComparativaAnual(nombre);
        const ta = document.getElementById('condFaltasRef');
        if (!ta || !Array.isArray(datos)) return;
        let ref = null;
        const idxActivo = datos.findIndex(d => d.anio === ANIO_ACTIVO);
        if (idxActivo > 0) {
            ref = datos[idxActivo - 1];
        } else {
            const previos = datos.filter(d => d.anio !== ANIO_ACTIVO && (d.leves + d.graves + d.muyGraves + d.tardanzas) > 0);
            if (previos.length) ref = previos[previos.length - 1];
        }
        if (ref && (ref.leves + ref.graves + ref.muyGraves + ref.tardanzas) > 0) {
            ta.value = `${ref.anio}: ${ref.leves} leves, ${ref.graves} graves, ${ref.muyGraves} muy graves, ${ref.tardanzas} tardanzas.`;
        } else {
            ta.placeholder = 'Sin datos del año anterior.';
        }
    } catch (e) {
        const ta = document.getElementById('condFaltasRef');
        if (ta) ta.placeholder = '';
    }
}

async function guardarCondicional(event) {
    event.preventDefault();
    const nombre = document.getElementById('condNombre').value;
    const curso = document.getElementById('condCurso').value;
    const motivo = document.getElementById('condMotivo').value.trim();
    const faltasRef = document.getElementById('condFaltasRef').value.trim();
    const obs = document.getElementById('condObs').value.trim();
    const fecha = document.getElementById('condFecha').value.trim();
    if (!motivo) { avisoCondicional('Indique el motivo.'); return; }

    const registro = {
        'Año Escolar': ANIO_ACTIVO,
        'Nombre Estudiante': nombre,
        'Curso': curso,
        'Motivo': motivo,
        'Faltas de referencia': faltasRef,
        'Fecha registro': fecha,
        'Estado': 'Vigente',
        'Observaciones': obs,
        'Registrado por': ''
    };

    const btn = event.submitter;
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }

    try {
        await enviarGoogleSheets(CONFIG.urlCondicionales, registro, 'agregar');
        // Actualización optimista en memoria (la hoja ya lo tiene; se sincroniza al recargar la página)
        datosCondicionales.push(registro);
        cerrarMarcarCondicional();
        refrescarVistasCondicional(nombre);
        mostrarNotificacionToast('✅ Estudiante marcado como condicional.');
    } catch (e) {
        console.error('Error al guardar condicional:', e);
        avisoCondicional('No se pudo guardar. Intenta de nuevo.');
        if (btn) { btn.disabled = false; btn.textContent = '💾 Guardar'; }
    }
}

// Levantar la condición (cambia Estado a "Levantado") desde el historial
function levantarCondicionalDesde(nombre) {
    const cond = esCondicional(nombre);
    if (!cond) { avisoCondicional('Este estudiante no tiene una condición vigente.'); return; }
    levantarCondicional(datosCondicionales.indexOf(cond));
}

function marcarIncumplidoDesde(nombre) {
    const cond = esCondicional(nombre);
    if (!cond) { avisoCondicional('Este estudiante no tiene una condición vigente.'); return; }
    marcarIncumplido(datosCondicionales.indexOf(cond));
}

// Cambia el Estado de un registro condicional (Vigente/Levantado/Incumplido)
async function cambiarEstadoCondicional(indice, nuevoEstado) {
    if (indice < 0 || indice >= datosCondicionales.length) return false;
    const cond = datosCondicionales[indice];
    const actualizado = Object.assign({}, cond, { 'Estado': nuevoEstado });
    try {
        await enviarGoogleSheets(CONFIG.urlCondicionales, actualizado, 'actualizar', indice);
        datosCondicionales[indice] = actualizado; // optimista
        const nombre = cond['Nombre Estudiante'] || cond.estudiante || '';
        refrescarVistasCondicional(nombre);
        if (document.getElementById('modalCondicionales')) verCondicionales();
        return true;
    } catch (e) {
        console.error('Error al cambiar estado condicional:', e);
        avisoCondicional('No se pudo actualizar. Intenta de nuevo.');
        return false;
    }
}

function levantarCondicional(indice) {
    if (indice < 0 || indice >= datosCondicionales.length) return;
    mostrarModalConfirmacion('Levantar condición', '¿Levantar la condición de este estudiante? Su estado pasará a "Levantado".', true, async () => {
        if (await cambiarEstadoCondicional(indice, 'Levantado')) mostrarNotificacionToast('✅ Condición levantada.');
    }, 'Levantar');
}

function marcarIncumplido(indice) {
    if (indice < 0 || indice >= datosCondicionales.length) return;
    mostrarModalConfirmacion('Marcar incumplido', '¿Marcar la condición como INCUMPLIDA para este estudiante?', true, async () => {
        if (await cambiarEstadoCondicional(indice, 'Incumplido')) mostrarNotificacionToast('✅ Estado actualizado a "Incumplido".');
    }, 'Marcar incumplido');
}

// Aviso al registrar una incidencia a un estudiante condicional vigente (Fase 2)
function alertarCondicionalIncidencia(nombre, gravedad) {
    const cond = esCondicional(nombre);
    if (!cond) return;
    const idx = datosCondicionales.indexOf(cond);
    const grav = gravedad || '';
    const motivo = cond['Motivo'] || cond.motivo || '';
    const existente = document.getElementById('modalAvisoCondicional');
    if (existente) existente.remove();

    const overlay = document.createElement('div');
    overlay.id = 'modalAvisoCondicional';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:3200;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:520px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>⚠️ Estudiante Condicional</h2>
            <span class="close" onclick="document.getElementById('modalAvisoCondicional').remove()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <p style="margin-bottom:12px;"><strong>${nombre}</strong> está marcado como <strong>CONDICIONAL</strong> este año escolar.</p>
            <p style="margin-bottom:16px;color:#555;">Acabas de registrarle una incidencia${grav ? ' <strong>' + grav + '</strong>' : ''}. Esto podría implicar el <strong>incumplimiento</strong> de su condición. Revisa y decide si corresponde marcarla como incumplida.</p>
            ${motivo ? `<p style="margin-bottom:16px;color:#555;"><strong>Motivo de la condición:</strong> ${motivo}</p>` : ''}
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button class="btn btn-primary" onclick="document.getElementById('modalAvisoCondicional').remove(); marcarIncumplido(${idx});">Marcar Incumplido</button>
                <button class="btn btn-secondary" onclick="document.getElementById('modalAvisoCondicional').remove()">Continuar sin marcar</button>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
}

// Refresca insignias/botones donde aparezca el estudiante
function refrescarVistasCondicional(nombre) {
    // Listado de estudiantes (si está abierto)
    if (document.getElementById('bodyEstudiantes')) {
        if (document.getElementById('buscarEst') && typeof buscarEstudiantes === 'function') {
            buscarEstudiantes();
        } else if (typeof cargarTablaEstudiantes === 'function') {
            cargarTablaEstudiantes();
        }
    }
    // Encabezado del historial (si está abierto)
    const area = document.getElementById('condicionalHistorialArea');
    if (area) {
        const est = datosEstudiantes.find(x => (x['Nombre Completo'] || x.nombre || '').toLowerCase() === (nombre || '').toLowerCase());
        const curso = est ? (est['Curso'] || est.curso || '') : '';
        area.innerHTML = htmlCondicionalEncabezadoInner(nombre, curso);
    }
    // Vista de candidatos sugeridos (si está abierta)
    if (document.getElementById('sugeridosContent') && typeof calcularSugeridos === 'function') {
        calcularSugeridos();
    }
}

// Vista de todos los condicionales del año activo
// Convierte una fecha (ISO o texto) a formato corto d/m/aaaa, sin desfase de zona horaria
function formatearFechaCorta(valor) {
    if (!valor) return '';
    const s = String(valor).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${parseInt(m[3], 10)}/${parseInt(m[2], 10)}/${m[1]}`;
    return s;
}

function verCondicionales() {
    const existente = document.getElementById('modalCondicionales');
    if (existente) existente.remove();

    const vigentes = datosCondicionales.filter(c => esAnioActivo(c) && (c['Estado'] || c.estado || 'Vigente') === 'Vigente');
    const filasArr = datosCondicionales.map((c, i) => {
        if (!esAnioActivo(c)) return '';
        const nom = c['Nombre Estudiante'] || c.estudiante || '-';
        const cur = c['Curso'] || c.curso || '-';
        const mot = c['Motivo'] || c.motivo || '';
        const fec = formatearFechaCorta(c['Fecha registro'] || c.fecha || '');
        const est = c['Estado'] || c.estado || 'Vigente';
        const colorEst = est === 'Vigente' ? '#f59e0b' : (est === 'Incumplido' ? '#dc2626' : '#16a34a');
        const acciones = est === 'Vigente'
            ? `<button class="btn btn-success" style="padding:4px 12px;font-size:0.8em;margin:0;" onclick="levantarCondicional(${i})">Levantar</button>
               <button class="btn btn-primary" style="padding:4px 12px;font-size:0.8em;margin:0;" onclick="marcarIncumplido(${i})">Incumplido</button>`
            : '';
        return `<tr>
            <td style="vertical-align:middle;"><strong>${nom}</strong></td>
            <td style="vertical-align:middle;">${cur}</td>
            <td style="max-width:300px;vertical-align:middle;">${mot}</td>
            <td style="white-space:nowrap;vertical-align:middle;">${fec}</td>
            <td style="vertical-align:middle;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span style="background:${colorEst};color:white;padding:3px 10px;border-radius:12px;font-size:0.8em;white-space:nowrap;">${est}</span>
                    ${acciones}
                </div>
            </td>
        </tr>`;
    }).filter(Boolean);
    const filas = filasArr.length ? filasArr.join('') : '<tr><td colspan="5" style="text-align:center;padding:30px;color:#999;">No hay estudiantes condicionales registrados en el año activo.</td></tr>';

    const overlay = document.createElement('div');
    overlay.id = 'modalCondicionales';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:2500;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:1360px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>⚠️ Estudiantes Condicionales · ${ANIO_ACTIVO || ''}</h2>
            <span class="close" onclick="document.getElementById('modalCondicionales').remove()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <p style="margin-bottom:14px;color:#666;">Condicionales vigentes: <strong>${vigentes.length}</strong></p>
            <div style="margin-bottom:14px;">
                <button class="btn btn-primary" onclick="abrirSugeridosCondicional()">💡 Candidatos sugeridos (año anterior)</button>
            </div>
            <div class="table-container">
                <table>
                    <thead><tr><th>Nombre</th><th>Curso</th><th>Motivo</th><th>Fecha</th><th>Estado</th></tr></thead>
                    <tbody>${filas}</tbody>
                </table>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
}


// ============================================================
// MÓDULO: CITACIONES A PADRES (seguimiento de citas)
// Hoja "Citaciones": Año Escolar | Estudiante | Curso | Motivo |
// Fecha de citación | Medio | Fecha de la cita | Asistencia | Excusa |
// Acuerdos | Cumplimiento | Observaciones | Registrado por
// (Se carga SIN filtro de año → índices absolutos; se filtra por año en memoria)
// ============================================================
let datosCitaciones = [];
let _filtroCitaciones = 'todas';
let _buscarCitaciones = '';

async function recargarCitaciones() {
    if (!CONFIG.urlCitaciones) return;
    try {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlCitaciones);
        datosCitaciones = Array.isArray(datos) ? datos : [];
    } catch (e) { console.error('Error al cargar citaciones:', e); }
}

function avisoCitacion(mensaje, titulo = 'Aviso') {
    if (typeof mostrarModalConfirmacion === 'function') mostrarModalConfirmacion(titulo, mensaje, false, null, 'Aceptar');
    else alert(mensaje);
}

function colorAsistencia(a) {
    a = a || 'Pendiente';
    return a === 'Asistió' ? '#16a34a' : a === 'No asistió' ? '#dc2626' : a === 'Reprogramada' ? '#7c3aed' : '#f59e0b';
}
function colorCumplimiento(c) {
    c = c || 'Sin revisar';
    return c === 'Cumplido' ? '#16a34a' : c === 'Parcial' ? '#f59e0b' : c === 'Incumplido' ? '#dc2626' : '#6b7280';
}

// ---- Vista principal ----
function verCitaciones() {
    const existente = document.getElementById('modalCitaciones');
    if (existente) existente.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modalCitaciones';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:2500;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:1360px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>📨 Citaciones a Padres · ${ANIO_ACTIVO || ''}</h2>
            <span class="close" onclick="document.getElementById('modalCitaciones').remove()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
                <button class="btn btn-primary" onclick="abrirNuevaCitacion()">➕ Nueva citación</button>
                <span style="color:#666;">Filtrar:</span>
                <select id="filtroCitaciones" onchange="_filtroCitaciones=this.value; renderTablaCitaciones();" style="padding:8px;">
                    <option value="todas">Todas</option>
                    <option value="pendientes">Pendientes de asistir</option>
                    <option value="acuerdos">Acuerdos por revisar</option>
                    <option value="incumplidos">Incumplidos</option>
                </select>
                <div style="position:relative;min-width:340px;flex:1;max-width:460px;">
                    <input type="text" id="buscarCitaciones" placeholder="🔍 Buscar estudiante..." autocomplete="off" oninput="buscarCitacionesInput(this.value)" onblur="setTimeout(function(){var c=document.getElementById('sugerenciasBuscarCit'); if(c) c.style.display='none';},150)" style="padding:8px;width:100%;">
                    <div id="sugerenciasBuscarCit" style="display:none;position:absolute;z-index:20;background:white;border:1px solid #ccc;max-height:220px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <button class="btn btn-success" onclick="exportarCitacionesPDF()">📥 PDF</button>
            </div>
            <div class="table-container">
                <table>
                    <thead><tr>
                        <th>Estudiante</th><th>Curso</th><th>Motivo</th><th>Cita</th>
                        <th>Medio</th><th>Asistencia</th><th>Acuerdos</th><th>Cumplimiento</th>
                    </tr></thead>
                    <tbody id="bodyCitaciones"></tbody>
                </table>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const sel = document.getElementById('filtroCitaciones');
    if (sel) sel.value = _filtroCitaciones;
    const bsc = document.getElementById('buscarCitaciones');
    if (bsc) bsc.value = _buscarCitaciones;
    renderTablaCitaciones();
    // Recargar del servidor y volver a renderizar (por si la carga inicial
    // falló o fue lenta y datosCitaciones quedó vacío).
    if (typeof recargarCitaciones === 'function') {
        recargarCitaciones().then(() => renderTablaCitaciones()).catch(() => {});
    }
}

function citacionPasaFiltro(c) {
    const asist = c['Asistencia'] || 'Pendiente';
    const cumpl = c['Cumplimiento'] || 'Sin revisar';
    const tieneAcuerdos = (c['Acuerdos'] || '').trim() !== '';
    switch (_filtroCitaciones) {
        case 'pendientes': return asist === 'Pendiente' || asist === 'Reprogramada';
        case 'acuerdos': return tieneAcuerdos && cumpl === 'Sin revisar';
        case 'incumplidos': return cumpl === 'Incumplido';
        default: return true;
    }
}

// Quita acentos y pasa a minúsculas (para buscar sin importar tildes)
function _sinAcentos(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Citaciones visibles según año activo + filtro + búsqueda por estudiante
function citacionesVisibles() {
    const q = _sinAcentos((_buscarCitaciones || '').trim());
    return (datosCitaciones || []).filter(c => {
        if (!esAnioActivo(c) || !citacionPasaFiltro(c)) return false;
        if (q) {
            const nom = _sinAcentos(c['Estudiante'] || c['Nombre Estudiante'] || '');
            if (!nom.includes(q)) return false;
        }
        return true;
    });
}

function renderTablaCitaciones() {
    const tbody = document.getElementById('bodyCitaciones');
    if (!tbody) return;
    const q = _sinAcentos((_buscarCitaciones || '').trim());
    const filas = datosCitaciones.map((c, i) => {
        if (!esAnioActivo(c) || !citacionPasaFiltro(c)) return '';
        if (q && !_sinAcentos(c['Estudiante'] || c['Nombre Estudiante'] || '').includes(q)) return '';
        const nom = c['Estudiante'] || '-';
        const cur = c['Curso'] || '-';
        const mot = c['Motivo'] || '';
        const fechaCita = formatearFechaCorta(c['Fecha de la cita'] || '');
        const medio = c['Medio'] || '';
        const asist = c['Asistencia'] || 'Pendiente';
        const acuerdos = c['Acuerdos'] || '';
        const cumpl = c['Cumplimiento'] || 'Sin revisar';
        const acuerdosCorto = acuerdos ? (acuerdos.length > 70 ? acuerdos.substring(0, 70) + '…' : acuerdos) : '<em style="color:#999;">—</em>';
        return `<tr>
            <td style="vertical-align:middle;"><strong>${nom}</strong></td>
            <td style="vertical-align:middle;">${cur}</td>
            <td style="max-width:170px;vertical-align:middle;">${mot}</td>
            <td style="white-space:nowrap;vertical-align:middle;">${fechaCita}</td>
            <td style="vertical-align:middle;">${medio}</td>
            <td style="vertical-align:middle;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span style="background:${colorAsistencia(asist)};color:white;padding:3px 9px;border-radius:12px;font-size:0.78em;white-space:nowrap;">${asist}</span>
                    <button class="btn" style="background:#059669;color:white;padding:2px 8px;font-size:0.72em;margin:0;" onclick="editarAsistencia(${i})" title="Editar asistencia">✎</button>
                </div>
            </td>
            <td style="max-width:230px;vertical-align:middle;">
                <div style="display:flex;align-items:center;gap:6px;">
                    <span style="font-size:0.85em;color:#444;flex:1;">${acuerdosCorto}</span>
                    <button class="btn" style="background:#2a5298;color:white;padding:2px 8px;font-size:0.72em;margin:0;" onclick="editarAcuerdos(${i})" title="Editar acuerdos">✎</button>
                </div>
            </td>
            <td style="vertical-align:middle;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span style="background:${colorCumplimiento(cumpl)};color:white;padding:3px 9px;border-radius:12px;font-size:0.78em;white-space:nowrap;">${cumpl}</span>
                    <button class="btn" style="background:#059669;color:white;padding:2px 8px;font-size:0.72em;margin:0;" onclick="editarCumplimiento(${i})" title="Editar cumplimiento">✎</button>
                </div>
            </td>
        </tr>`;
    }).filter(Boolean);
    tbody.innerHTML = filas.length ? filas.join('') : '<tr><td colspan="8" style="text-align:center;padding:30px;color:#999;">No hay citaciones para este filtro.</td></tr>';
}

// ---- Autocompletado del buscador por estudiante ----
function buscarCitacionesInput(val) {
    _buscarCitaciones = val;
    renderTablaCitaciones();
    const cont = document.getElementById('sugerenciasBuscarCit');
    if (!cont) return;
    const q = _sinAcentos((val || '').trim());
    if (q.length < 2) { cont.style.display = 'none'; return; }
    const lista = (datosEstudiantes || []).filter(e =>
        _sinAcentos(e['Nombre Completo'] || e.nombre || '').includes(q)
    ).slice(0, 8);
    if (!lista.length) { cont.style.display = 'none'; return; }
    cont.innerHTML = lista.map(e => {
        const nom = (e['Nombre Completo'] || e.nombre || '');
        const n = nom.replace(/'/g, "\\'");
        return `<div style="padding:9px 12px;cursor:pointer;border-bottom:1px solid #eee;" onmousedown="seleccionarBuscarCitacion('${n}')"><strong>${nom}</strong><br><small style="color:#666;">${e['Curso'] || e.curso || ''}</small></div>`;
    }).join('');
    cont.style.display = 'block';
}

function seleccionarBuscarCitacion(nombre) {
    _buscarCitaciones = nombre;
    const inp = document.getElementById('buscarCitaciones');
    if (inp) inp.value = nombre;
    const cont = document.getElementById('sugerenciasBuscarCit');
    if (cont) cont.style.display = 'none';
    renderTablaCitaciones();
}

// ---- Exportar PDF de la búsqueda/filtro actual ----
function exportarCitacionesPDF() {
    const lista = citacionesVisibles();
    if (!lista.length) {
        avisoCitacion('No hay citaciones para exportar con el filtro/búsqueda actual.');
        return;
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
        avisoCitacion('No se pudo generar el PDF (falta la librería).');
        return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    const q = (_buscarCitaciones || '').trim();
    const titulo = q ? `Citaciones — ${q}` : `Citaciones a Padres ${ANIO_ACTIVO || ''}`;
    const startY = agregarEncabezadoCENSA(doc, titulo);

    const body = lista.map(c => [
        c['Estudiante'] || c['Nombre Estudiante'] || '',
        c['Curso'] || '',
        c['Motivo'] || '',
        formatearFechaCorta(c['Fecha de la cita'] || ''),
        c['Medio'] || '',
        c['Asistencia'] || 'Pendiente',
        c['Acuerdos'] || '',
        c['Cumplimiento'] || 'Sin revisar'
    ]);

    doc.autoTable({
        startY: startY,
        head: [['Estudiante', 'Curso', 'Motivo', 'Cita', 'Medio', 'Asistencia', 'Acuerdos', 'Cumplimiento']],
        body: body,
        theme: 'grid',
        headStyles: { fillColor: [5, 150, 105] },
        styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
        columnStyles: {
            0: { cellWidth: 48 },
            1: { cellWidth: 16, halign: 'center' },
            2: { cellWidth: 32 },
            3: { cellWidth: 20, halign: 'center' },
            4: { cellWidth: 20 },
            5: { cellWidth: 24, halign: 'center' },
            6: { cellWidth: 65 },
            7: { cellWidth: 24, halign: 'center' }
        }
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total: ${lista.length} citación(es)`, 14, finalY);
    if (q) doc.text(`Búsqueda: "${q}"`, 14, finalY + 5);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + (q ? 10 : 5));

    const sufijo = (q || ANIO_ACTIVO || '').replace(/[^a-z0-9áéíóúñ]/gi, '_');
    doc.save(`Citaciones_${sufijo}_${new Date().toISOString().split('T')[0]}.pdf`);
}

// ---- Nueva citación ----
function abrirNuevaCitacion() {    const existente = document.getElementById('modalNuevaCitacion');
    if (existente) existente.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modalNuevaCitacion';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:3000;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:620px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>➕ Nueva Citación</h2>
            <span class="close" onclick="cerrarNuevaCitacion()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <form id="formCitacion" onsubmit="guardarCitacion(event)" autocomplete="off">
                <div class="form-group" style="position:relative;">
                    <label>Estudiante *</label>
                    <input type="text" id="citEstudiante" required placeholder="Escriba el nombre..." autocomplete="off" style="width:100%;">
                    <input type="hidden" id="citCurso">
                    <div id="citSugerencias" style="display:none;position:absolute;z-index:10;background:white;border:1px solid #ccc;max-height:200px;overflow-y:auto;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.1);"></div>
                </div>
                <div class="form-group">
                    <label>Motivo *</label>
                    <select id="citMotivo" required style="width:100%;" onchange="toggleMotivoOtro()">
                        <option value="">-- Seleccione --</option>
                        <option value="Comportamiento en clase">Comportamiento en clase</option>
                        <option value="Agresividad física o verbal">Agresividad física o verbal</option>
                        <option value="Tardanzas frecuentes">Tardanzas frecuentes</option>
                        <option value="Bajo rendimiento académico">Bajo rendimiento académico</option>
                        <option value="Seguimiento de acuerdos previos">Seguimiento de acuerdos previos</option>
                        <option value="Problemas de convivencia">Problemas de convivencia</option>
                        <option value="Daño a mobiliario de la escuela">Daño a mobiliario de la escuela</option>
                        <option value="Bullying">Bullying</option>
                        <option value="Cyber Bullying">Cyber Bullying</option>
                        <option value="Uso de dispositivos sin autorización">Uso de dispositivos sin autorización</option>
                        <option value="Uso inadecuado de redes sociales">Uso inadecuado de redes sociales</option>
                        <option value="Faltas frecuentes a la uniformidad">Faltas frecuentes a la uniformidad</option>
                        <option value="Presentación personal">Presentación personal</option>
                        <option value="Falta de respeto a maestro/a">Falta de respeto a maestro/a</option>
                        <option value="Falta de respeto a personal administrativo o de apoyo">Falta de respeto a personal administrativo o de apoyo</option>
                        <option value="Otro">Otro (especificar)</option>
                    </select>
                    <input type="text" id="citMotivoOtro" placeholder="Escriba el motivo..." style="width:100%;margin-top:8px;display:none;">
                </div>
                <div class="form-group">
                    <label>Fecha de la cita</label>
                    <input type="date" id="citFechaCita" style="width:100%;">
                </div>
                <div class="form-group">
                    <label>Medio de citación</label>
                    <select id="citMedio" style="width:100%;">
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="Circular">Circular</option>
                    </select>
                </div>
                <div class="form-group">
                    <label>Observaciones</label>
                    <textarea id="citObs" rows="2" style="width:100%;"></textarea>
                </div>
                <div style="display:flex;gap:10px;margin-top:10px;">
                    <button type="submit" class="btn btn-primary">💾 Guardar</button>
                    <button type="button" class="btn btn-secondary" onclick="cerrarNuevaCitacion()">Cancelar</button>
                </div>
            </form>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const input = document.getElementById('citEstudiante');
    const cont = document.getElementById('citSugerencias');
    input.addEventListener('input', function () {
        const q = input.value.toLowerCase().trim();
        if (q.length < 2) { cont.style.display = 'none'; return; }
        const lista = (datosEstudiantes || []).filter(e => (e['Nombre Completo'] || e.nombre || '').toLowerCase().includes(q)).slice(0, 8);
        if (!lista.length) { cont.style.display = 'none'; return; }
        cont.innerHTML = lista.map(e => {
            const n = (e['Nombre Completo'] || e.nombre || '').replace(/'/g, "\\'");
            const cu = (e['Curso'] || e.curso || '').replace(/'/g, "\\'");
            return `<div style="padding:9px 12px;cursor:pointer;border-bottom:1px solid #eee;" onmousedown="seleccionarEstCitacion('${n}','${cu}')"><strong>${e['Nombre Completo'] || e.nombre || ''}</strong><br><small style="color:#666;">${e['Curso'] || e.curso || ''}</small></div>`;
        }).join('');
        cont.style.display = 'block';
    });
    document.addEventListener('click', function (ev) {
        if (cont && ev.target !== input && !cont.contains(ev.target)) cont.style.display = 'none';
    });
}
function seleccionarEstCitacion(nombre, curso) {
    const i = document.getElementById('citEstudiante'); if (i) i.value = nombre;
    const c = document.getElementById('citCurso'); if (c) c.value = curso;
    const s = document.getElementById('citSugerencias'); if (s) s.style.display = 'none';
}
function cerrarNuevaCitacion() {
    const m = document.getElementById('modalNuevaCitacion'); if (m) m.remove();
}

function toggleMotivoOtro() {
    const sel = document.getElementById('citMotivo');
    const otro = document.getElementById('citMotivoOtro');
    if (!sel || !otro) return;
    if (sel.value === 'Otro') {
        otro.style.display = 'block';
        otro.focus();
    } else {
        otro.style.display = 'none';
        otro.value = '';
    }
}

function toggleTipoConductaOtro() {
    const sel = document.getElementById('tipoConducta');
    const otro = document.getElementById('tipoConductaOtro');
    if (!sel || !otro) return;
    if (sel.value === 'Otros') {
        otro.style.display = 'block';
        otro.focus();
    } else {
        otro.style.display = 'none';
        otro.value = '';
    }
}

// Mapa que clasifica cada Tipo de Conducta en su Tipo de Falta (Leve / Grave / Muy Grave)
const MAPA_CONDUCTA_FALTA = {
    // FALTAS LEVES
    'Llegada tarde al aula': 'Leve',
    'Salir sin permiso del aula': 'Leve',
    'Indisciplina en el aula': 'Leve',
    'Uso de dispositivos tecnológicos sin autorización': 'Leve',
    'Uso de lenguaje obsceno o soez': 'Leve',
    'Faltas frecuentes por uniformidad': 'Leve',
    'Presentación personal (corte de pelo, uso correcto del uniforme)': 'Leve',
    'Presentación personal (uñas postizas, maquillaje, tintes o mechones)': 'Leve',
    // FALTAS GRAVES
    'Agresión verbal': 'Grave',
    'Bullying': 'Grave',
    'Falta de respeto a compañero/a': 'Grave',
    'Falta de respeto a maestro/a': 'Grave',
    'Falta de respeto a personal administrativo o de apoyo': 'Grave',
    'Desafío a la autoridad': 'Grave',
    'Daño a mobiliario de la escuela': 'Grave',
    'Daño a pertenencia de compañero/a': 'Grave',
    'Uso inadecuado de redes sociales': 'Grave',
    'Fraude académico / copia en evaluaciones': 'Grave',
    'Conducta inapropiada en actos cívicos o actividades institucionales': 'Grave',
    // FALTAS MUY GRAVES
    'Agresión física': 'Muy Grave',
    'Cyberbullying': 'Muy Grave',
    'Salida del centro sin autorización': 'Muy Grave',
    'Consumo o portación de sustancias prohibidas': 'Muy Grave',
    'Portación de objetos peligrosos o prohibidos': 'Muy Grave',
    'Falsificación de firma o documentos': 'Muy Grave'
};

// Al elegir el Tipo de Conducta: autollena el Tipo de Falta según la categoría
// y muestra/oculta el campo libre cuando se elige "Otros".
function onCambioTipoConducta() {
    const selCond = document.getElementById('tipoConducta');
    const selFalta = document.getElementById('tipoFalta');
    if (selCond && selFalta) {
        const falta = MAPA_CONDUCTA_FALTA[selCond.value];
        if (falta) {
            // Conducta categorizada: autollenar el Tipo de Falta
            selFalta.value = falta;
        }
        // Si es "Otros" (o vacío), se deja el Tipo de Falta como está para elección manual
    }
    toggleTipoConductaOtro();
}

function toggleMotivoReunionOtro() {
    const sel = document.getElementById('motivoReunion');
    const otro = document.getElementById('motivoReunionOtro');
    if (!sel || !otro) return;
    if (sel.value === 'Otro') {
        otro.style.display = 'block';
        otro.focus();
    } else {
        otro.style.display = 'none';
        otro.value = '';
    }
}

// Manejador combinado del campo Motivo de la Reunión: controla el campo "Otro",
// el botón para añadir tardanzas (solo "Tardanzas frecuentes") y el botón de
// acuerdos sugeridos (todos los motivos que tengan acuerdos definidos).
function onCambioMotivoReunion() {
    toggleMotivoReunionOtro();
    const sel = document.getElementById('motivoReunion');
    const motivo = sel ? sel.value : '';
    const helper = document.getElementById('tardanzasReunionHelper');
    const info = document.getElementById('tardanzasReunionInfo');
    const btnTard = document.getElementById('btnTardanzasReunion');
    const btnAcu = document.getElementById('btnAcuerdosReunion');
    const texto = document.getElementById('reunionHelperTexto');

    const esTardanzas = (motivo === 'Tardanzas frecuentes');
    const tieneAcuerdos = !!(typeof ACUERDOS_POR_MOTIVO !== 'undefined' && ACUERDOS_POR_MOTIVO[motivo]);

    if (btnTard) btnTard.style.display = esTardanzas ? 'inline-block' : 'none';
    if (btnAcu) btnAcu.style.display = tieneAcuerdos ? 'inline-block' : 'none';
    if (helper) helper.style.display = (esTardanzas || tieneAcuerdos) ? 'block' : 'none';
    if (texto) {
        texto.textContent = esTardanzas
            ? '💡 Para agilizar el acta puede añadir las tardanzas del mes del estudiante y/o los acuerdos sugeridos para este motivo.'
            : '💡 Para agilizar el acta puede añadir los acuerdos sugeridos para este motivo.';
    }
    if (info) info.textContent = '';
}

// Añade al campo "Situación Tratada" la lista de fechas en que el estudiante
// seleccionado ha llegado tarde (año escolar activo), sin borrar lo ya escrito.
// Acuerdos sugeridos por motivo de la reunión (texto fijo aprobado por el centro)
const ACUERDOS_POR_MOTIVO = {
    'Indisciplina en el aula': [
        'El estudiante se compromete a mantener una conducta disciplinada y respetuosa, siguiendo las indicaciones del docente durante el desarrollo de las clases.',
        'El estudiante respetará las normas del aula y evitará interrumpir el proceso de enseñanza-aprendizaje de sus compañeros.',
        'El padre/madre o tutor dará seguimiento en casa a la conducta del estudiante y reforzará la importancia de la disciplina y el respeto.',
        'La UGC, junto con los docentes, observará la conducta del estudiante durante las próximas semanas y registrará cualquier nueva incidencia.',
        'De persistir la indisciplina, se aplicarán las medidas contempladas en el Manual de Convivencia y se convocará a una nueva reunión de seguimiento.'
    ],
    'Tardanzas frecuentes': [
        'El padre/madre o tutor se compromete a garantizar la llegada puntual del estudiante al centro, respetando el horario de entrada establecido.',
        'La familia revisará y ajustará la rutina matutina (hora de dormir, preparación la noche anterior, transporte) para evitar nuevas tardanzas.',
        'El tutor notificará por escrito al centro cualquier situación justificada que pueda ocasionar una llegada tardía; esta notificación la puede entregar el mismo estudiante a su llegada.',
        'La UGC dará seguimiento a la asistencia del estudiante durante las próximas semanas y registrará cualquier nueva tardanza.',
        'Se informará a la familia si persisten las tardanzas, pudiendo aplicarse las medidas contempladas en el Manual de Convivencia.'
    ],
    'Uso de dispositivos tecnológicos sin autorización': [
        'El estudiante se compromete a no utilizar dispositivos electrónicos dentro del centro sin la debida autorización.',
        'El estudiante mantendrá el dispositivo apagado o guardado durante la jornada, según las normas establecidas por el centro.',
        'El padre/madre o tutor apoyará el cumplimiento de esta norma y reforzará en casa el uso responsable de los dispositivos.',
        'La UGC dará seguimiento al cumplimiento de este acuerdo durante las próximas semanas.',
        'De reincidir, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Uso de lenguaje obsceno o soez': [
        'El estudiante se compromete a expresarse con respeto y a eliminar de su vocabulario el uso de lenguaje obsceno o soez dentro del centro.',
        'El estudiante mantendrá un trato cordial y respetuoso hacia sus compañeros, docentes y demás miembros de la comunidad educativa.',
        'El padre/madre o tutor reforzará en casa los valores de respeto y buena comunicación.',
        'La UGC dará seguimiento a la conducta del estudiante y, de ser necesario, le ofrecerá orientación.',
        'De repetirse la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Faltas frecuentes por uniformidad': [
        'El estudiante se compromete a asistir al centro con el uniforme completo y correcto, según lo establecido por la institución.',
        'El padre/madre o tutor velará por que el estudiante cuente con el uniforme adecuado y lo porte correctamente cada día.',
        'El estudiante mantendrá el uniforme limpio y en buen estado como muestra de respeto a la institución.',
        'La UGC dará seguimiento al cumplimiento de la uniformidad durante las próximas semanas y registrará cualquier nueva falta.',
        'De persistir las faltas, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Presentación personal (corte de pelo, uso correcto del uniforme)': [
        'El estudiante se compromete a mantener una presentación personal adecuada, con el corte de pelo y el uso correcto del uniforme según las normas establecidas por el centro.',
        'El estudiante portará el uniforme completo, limpio y en buen estado como muestra de respeto a la institución.',
        'El padre/madre o tutor apoyará y supervisará el cumplimiento de las normas de presentación personal del estudiante.',
        'La UGC dará seguimiento al cumplimiento de este acuerdo y orientará al estudiante cuando sea necesario.',
        'De persistir la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Presentación personal (uñas postizas, maquillaje, tintes o mechones)': [
        'El estudiante se compromete a asistir al centro sin uñas postizas, maquillaje, tintes o mechones no permitidos, de acuerdo con las normas de imagen establecidas por la institución.',
        'El estudiante mantendrá una presentación personal sobria y acorde con el reglamento del centro.',
        'El padre/madre o tutor apoyará y supervisará el cumplimiento de estas normas de presentación personal.',
        'La UGC dará seguimiento al cumplimiento de este acuerdo y orientará al estudiante cuando sea necesario.',
        'De persistir la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Agresión verbal': [
        'El estudiante se compromete a mantener un trato respetuoso hacia sus compañeros, docentes y demás miembros de la comunidad educativa.',
        'El estudiante evitará toda agresión verbal (insultos, burlas o amenazas) y buscará resolver los conflictos de manera pacífica y dialogada.',
        'El padre/madre o tutor reforzará en casa los valores de respeto, tolerancia y sana convivencia.',
        'La UGC dará acompañamiento al estudiante y, de considerarse necesario, derivará el caso a orientación psicológica.',
        'De repetirse la conducta, se aplicarán las medidas disciplinarias contempladas en el Manual de Convivencia.'
    ],
    'Bullying': [
        'El estudiante se compromete a cesar de inmediato toda conducta de acoso, intimidación o maltrato hacia sus compañeros.',
        'El estudiante mantendrá un trato respetuoso y contribuirá a un ambiente escolar seguro y libre de violencia.',
        'El padre/madre o tutor reforzará en casa los valores de respeto, empatía y sana convivencia, y acompañará el proceso de cambio del estudiante.',
        'La UGC dará seguimiento al caso, brindará acompañamiento al estudiante afectado y, de ser necesario, derivará a orientación psicológica.',
        'De persistir el acoso, se aplicarán las medidas disciplinarias contempladas en el Manual de Convivencia.'
    ],
    'Falta de respeto a compañero/a': [
        'El estudiante se compromete a mantener un trato respetuoso y cordial hacia sus compañeros/as.',
        'El estudiante evitará burlas, ofensas o cualquier conducta que afecte la dignidad de sus compañeros/as.',
        'El padre/madre o tutor reforzará en casa los valores de respeto, empatía y sana convivencia.',
        'La UGC dará seguimiento a la conducta del estudiante y, de ser necesario, lo derivará a orientación.',
        'De repetirse la falta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Falta de respeto a maestro/a': [
        'El estudiante se compromete a mantener un trato respetuoso hacia sus maestros/as y a acatar sus indicaciones.',
        'El estudiante evitará responder de forma irrespetuosa, desafiante u ofensiva hacia el personal docente.',
        'El padre/madre o tutor reforzará en casa la importancia del respeto a la autoridad y al personal del centro.',
        'La UGC dará seguimiento a la conducta del estudiante y, de ser necesario, lo derivará a orientación.',
        'De repetirse la falta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Falta de respeto a personal administrativo o de apoyo': [
        'El estudiante se compromete a mantener un trato respetuoso hacia el personal administrativo y de apoyo del centro.',
        'El estudiante reconocerá y valorará la labor de todo el personal de la institución, dirigiéndose a ellos con cortesía.',
        'El padre/madre o tutor reforzará en casa la importancia del respeto hacia todos los miembros de la comunidad educativa.',
        'La UGC dará seguimiento a la conducta del estudiante y, de ser necesario, lo derivará a orientación.',
        'De repetirse la falta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Desafío a la autoridad': [
        'El estudiante se compromete a acatar las indicaciones y disposiciones del personal docente, administrativo y directivo del centro.',
        'El estudiante evitará conductas desafiantes o de desobediencia ante las normas e instrucciones de la institución.',
        'El padre/madre o tutor reforzará en casa el respeto a la autoridad y el cumplimiento de las normas.',
        'La UGC dará seguimiento a la conducta del estudiante y, de considerarse necesario, lo derivará a orientación psicológica.',
        'De persistir la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Daño a mobiliario de la escuela': [
        'El estudiante reconoce la falta cometida y se compromete a cuidar y hacer buen uso del mobiliario y las instalaciones del centro.',
        'El padre/madre o tutor se compromete a reparar o reponer el daño ocasionado, según lo que determine el centro.',
        'El estudiante se compromete a no repetir conductas que dañen los bienes de la escuela ni los de sus compañeros.',
        'La UGC dará seguimiento a la conducta del estudiante y verificará el cumplimiento de la reparación acordada.',
        'De repetirse la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Daño a pertenencia de compañero/a': [
        'El estudiante reconoce la falta cometida y se compromete a respetar y cuidar las pertenencias de sus compañeros/as.',
        'El padre/madre o tutor se compromete a reparar o reponer el daño ocasionado, según lo que determine el centro.',
        'El estudiante se compromete a no repetir conductas que dañen los bienes de sus compañeros/as.',
        'La UGC dará seguimiento a la conducta del estudiante y verificará el cumplimiento de la reparación acordada.',
        'De repetirse la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Uso inadecuado de redes sociales': [
        'El estudiante se compromete a hacer un uso responsable y respetuoso de las redes sociales, dentro y fuera del centro.',
        'El estudiante evitará publicar o difundir contenido que afecte la imagen, la dignidad o la integridad de compañeros, docentes o del centro educativo.',
        'El padre/madre o tutor supervisará la actividad del estudiante en redes sociales y reforzará las normas de convivencia digital.',
        'La UGC orientará al estudiante sobre el uso seguro y responsable de las redes sociales y dará seguimiento a la situación.',
        'De persistir la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Fraude académico / copia en evaluaciones': [
        'El estudiante reconoce la falta cometida y se compromete a actuar con honestidad en todas sus evaluaciones y asignaciones.',
        'El estudiante evitará copiar, plagiar o utilizar medios no permitidos durante las evaluaciones.',
        'El padre/madre o tutor reforzará en casa los valores de honestidad, responsabilidad y esfuerzo personal.',
        'La UGC y los docentes darán seguimiento al desempeño del estudiante y aplicarán los criterios de evaluación correspondientes a la falta.',
        'De repetirse la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Conducta inapropiada en actos cívicos o actividades institucionales': [
        'El estudiante se compromete a mantener una conducta respetuosa y apropiada durante los actos cívicos y las actividades institucionales.',
        'El estudiante participará con orden y respeto, evitando conductas que interrumpan o desluzcan dichas actividades.',
        'El padre/madre o tutor reforzará en casa la importancia del respeto a los símbolos patrios y a las actividades del centro.',
        'La UGC dará seguimiento a la conducta del estudiante en futuras actividades institucionales.',
        'De repetirse la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Agresión física': [
        'El estudiante se compromete a mantener un trato respetuoso y pacífico hacia sus compañeros, docentes y demás miembros de la comunidad educativa.',
        'El estudiante evitará toda agresión física (golpes, empujones u otras formas de violencia) y buscará resolver los conflictos de manera dialogada.',
        'El padre/madre o tutor reforzará en casa los valores de respeto, autocontrol y sana convivencia.',
        'La UGC dará acompañamiento al estudiante y, de considerarse necesario, derivará el caso a orientación psicológica.',
        'De repetirse la conducta, se aplicarán las medidas disciplinarias contempladas en el Manual de Convivencia.'
    ],
    'Cyberbullying': [
        'El estudiante se compromete a eliminar el contenido ofensivo y a cesar toda conducta de acoso o intimidación a través de medios digitales.',
        'El estudiante hará un uso responsable y respetuoso de las redes sociales y las plataformas digitales.',
        'El padre/madre o tutor supervisará el uso que el estudiante hace de los dispositivos e internet, y reforzará las normas de convivencia digital.',
        'La UGC dará seguimiento al caso, brindará acompañamiento al estudiante afectado y orientará sobre el uso seguro de las tecnologías.',
        'De repetirse la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Salida del centro sin autorización': [
        'El estudiante reconoce la falta cometida y se compromete a permanecer dentro del centro durante toda la jornada escolar.',
        'El estudiante no abandonará las instalaciones sin la debida autorización de las autoridades del centro y de su padre/madre o tutor.',
        'El padre/madre o tutor reforzará en casa la importancia de permanecer en el centro y de respetar las normas de seguridad.',
        'La UGC dará seguimiento a la asistencia y permanencia del estudiante durante las próximas semanas.',
        'De repetirse la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Consumo o portación de sustancias prohibidas': [
        'El estudiante reconoce la gravedad de la falta y se compromete a no consumir ni portar sustancias prohibidas dentro ni fuera del centro.',
        'El estudiante acepta participar en los procesos de orientación y acompañamiento que determine la institución.',
        'El padre/madre o tutor se compromete a dar seguimiento cercano al estudiante y a colaborar con el centro en su acompañamiento.',
        'La UGC dará seguimiento al caso y, de considerarse necesario, lo derivará a orientación psicológica o a las instancias correspondientes.',
        'De repetirse la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Portación de objetos peligrosos o prohibidos': [
        'El estudiante reconoce la falta cometida y se compromete a no portar objetos peligrosos o prohibidos dentro del centro.',
        'El estudiante entregará cualquier objeto de este tipo a las autoridades del centro y respetará las normas de seguridad.',
        'El padre/madre o tutor reforzará en casa la importancia de la seguridad y supervisará los objetos que el estudiante trae al centro.',
        'La UGC dará seguimiento a la conducta del estudiante durante las próximas semanas.',
        'De repetirse la situación, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ],
    'Falsificación de firma o documentos': [
        'El estudiante reconoce la falta cometida y se compromete a actuar con honestidad, absteniéndose de falsificar firmas o documentos.',
        'El estudiante se compromete a manejar de forma responsable y veraz las comunicaciones entre el centro y la familia.',
        'El padre/madre o tutor reforzará en casa los valores de honestidad y responsabilidad, y verificará las comunicaciones del centro.',
        'La UGC dará seguimiento a la conducta del estudiante y verificará la autenticidad de los documentos presentados.',
        'De repetirse la conducta, se aplicarán las medidas contempladas en el Manual de Convivencia.'
    ]
};

// Inserta en "Acuerdos Establecidos" los acuerdos sugeridos del motivo
// seleccionado, sin borrar lo ya escrito y sin duplicar.
function agregarAcuerdosSugeridos() {
    const info = document.getElementById('tardanzasReunionInfo');
    const setInfo = (txt) => { if (info) info.textContent = txt; };
    const sel = document.getElementById('motivoReunion');
    const motivo = sel ? sel.value : '';
    const acuerdos = ACUERDOS_POR_MOTIVO[motivo];
    if (!acuerdos || acuerdos.length === 0) {
        setInfo('No hay acuerdos sugeridos para este motivo.');
        return;
    }
    const ta = document.getElementById('acuerdosEstablecidos');
    if (!ta) return;
    const actual = (ta.value || '').trim();
    if (actual.includes(acuerdos[0])) {
        setInfo('Los acuerdos sugeridos ya están en el acta.');
        return;
    }
    const bloque = acuerdos.map((a, i) => `${i + 1}. ${a}`).join('\n');
    ta.value = actual ? (actual + '\n' + bloque) : bloque;
    setInfo('✓ Acuerdos sugeridos añadidos.');
}

async function agregarTardanzasAlActa() {
    const nombre = (document.getElementById('estudianteReunion').value || '').trim();
    const info = document.getElementById('tardanzasReunionInfo');
    const setInfo = (txt) => { if (info) info.textContent = txt; };

    if (!nombre) { setInfo('⚠️ Seleccione primero un estudiante.'); return; }

    // Cargar tardanzas si aún no están en memoria
    if ((!datosTardanzas || datosTardanzas.length === 0) && CONFIG.urlTardanzas && typeof cargarDatosDesdeGoogleSheets === 'function') {
        setInfo('Cargando tardanzas...');
        try {
            const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas);
            if (datos && datos.length > 0) datosTardanzas = datos;
        } catch (e) { /* continúa con lo que haya */ }
    }

    // Mes actual (aaaa-mm) a partir de la fecha de hoy; cada mes se trabaja aparte
    const _hoy = new Date();
    const anioMesActual = _hoy.getFullYear() + '-' + String(_hoy.getMonth() + 1).padStart(2, '0');
    const nombreMesActual = _hoy.toLocaleString('es', { month: 'long' });
    // aaaa-mm de una fecha, tolerante al formato (sin desfase de zona horaria)
    const mesKey = (f) => {
        const m = String(f).match(/^(\d{4})-(\d{2})/);
        if (m) return m[1] + '-' + m[2];
        const d = new Date(f);
        return isNaN(d) ? '' : (d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
    };

    const objetivo = normalizarNombreCmp(nombre);
    const tardsEst = (datosTardanzas || []).filter(t => {
        const n = t['Nombre Estudiante'] || t.estudiante || '';
        if (normalizarNombreCmp(n) !== objetivo) return false;
        // Solo las tardanzas del mes actual
        return mesKey(t['Fecha'] || t.fecha || '') === anioMesActual;
    });

    if (tardsEst.length === 0) {
        setInfo(`No hay tardanzas de este estudiante en ${nombreMesActual}.`);
        return;
    }

    // Clave de orden cronológico tolerante al formato
    const keyOf = (f) => {
        const m = String(f).match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? (m[1] + m[2] + m[3]) : String(f);
    };
    // Formato dd/mm/aaaa sin desfase de zona horaria para fechas ISO
    const fmt = (f) => {
        const s = String(f);
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return `${m[3]}/${m[2]}/${m[1]}`;
        const d = new Date(s);
        return isNaN(d) ? s : (String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear());
    };

    const fechas = tardsEst
        .map(t => t['Fecha'] || t.fecha || '')
        .filter(Boolean)
        .sort((a, b) => { const ka = keyOf(a), kb = keyOf(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });

    if (fechas.length === 0) {
        setInfo('El estudiante tiene tardanzas pero sin fecha registrada.');
        return;
    }

    const _mesCap = nombreMesActual.charAt(0).toUpperCase() + nombreMesActual.slice(1);
    const listado = fechas.map((f, i) => `${i + 1}. ${fmt(f)}`).join('\n');
    const bloque = `Tardanzas registradas en ${_mesCap} (${fechas.length}):\n${listado}`;

    const ta = document.getElementById('situacionTratada');
    const actual = (ta.value || '').trim();
    // Evitar duplicar el bloque si ya se añadió
    if (actual.includes('Tardanzas registradas')) {
        setInfo('Ya se agregó la lista de tardanzas al acta.');
        return;
    }
    ta.value = actual ? (actual + '\n\n' + bloque) : bloque;
    setInfo(`✓ ${fechas.length} tardanza(s) añadida(s) al acta.`);
}

async function guardarCitacion(event) {
    event.preventDefault();
    const nombre = document.getElementById('citEstudiante').value.trim();
    let curso = document.getElementById('citCurso').value.trim();
    let motivo = document.getElementById('citMotivo').value;
    const fechaCita = document.getElementById('citFechaCita').value;
    const medio = document.getElementById('citMedio').value;
    const obs = document.getElementById('citObs').value.trim();
    if (!nombre) { avisoCitacion('Seleccione un estudiante.'); return; }
    if (!motivo) { avisoCitacion('Seleccione el motivo.'); return; }
    if (motivo === 'Otro') {
        const otroEl = document.getElementById('citMotivoOtro');
        const otro = otroEl ? otroEl.value.trim() : '';
        if (!otro) { avisoCitacion('Escriba el motivo (seleccionó "Otro").'); return; }
        motivo = otro;
    }
    if (!curso) {
        const est = (datosEstudiantes || []).find(e => normalizarNombreCmp(e['Nombre Completo'] || e.nombre || '') === normalizarNombreCmp(nombre));
        curso = est ? (est['Curso'] || est.curso || '') : '';
    }
    const registro = {
        'Año Escolar': ANIO_ACTIVO,
        'Estudiante': nombre,
        'Curso': curso,
        'Motivo': motivo,
        'Fecha de citación': new Date().toLocaleDateString('es-DO'),
        'Medio': medio,
        'Fecha de la cita': fechaCita ? formatearFechaCorta(fechaCita) : '',
        'Asistencia': 'Pendiente',
        'Excusa': '',
        'Acuerdos': '',
        'Cumplimiento': 'Sin revisar',
        'Observaciones': obs,
        'Registrado por': ''
    };
    const btn = event.submitter;
    if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
    try {
        await enviarGoogleSheets(CONFIG.urlCitaciones, registro, 'agregar');
        datosCitaciones.push(registro);
        cerrarNuevaCitacion();
        if (document.getElementById('modalCitaciones')) renderTablaCitaciones();
        mostrarNotificacionToast('✅ Citación registrada.');
    } catch (e) {
        console.error('Error al guardar citación:', e);
        avisoCitacion('No se pudo guardar. Intenta de nuevo.');
        if (btn) { btn.disabled = false; btn.textContent = '💾 Guardar'; }
    }
}

// ---- Actualizar una citación por índice (fila real de la hoja) ----
async function actualizarCitacion(indice, cambios) {
    if (indice < 0 || indice >= datosCitaciones.length) return false;
    const actual = Object.assign({}, datosCitaciones[indice], cambios);
    try {
        await enviarGoogleSheets(CONFIG.urlCitaciones, actual, 'actualizar', indice);
        datosCitaciones[indice] = actual;
        if (document.getElementById('modalCitaciones')) renderTablaCitaciones();
        return true;
    } catch (e) {
        console.error('Error al actualizar citación:', e);
        avisoCitacion('No se pudo actualizar. Intenta de nuevo.');
        return false;
    }
}

function cerrarEditCit() { const m = document.getElementById('modalEditCit'); if (m) m.remove(); }

function editarAsistencia(indice) {
    const c = datosCitaciones[indice]; if (!c) return;
    const ex = document.getElementById('modalEditCit'); if (ex) ex.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modalEditCit'; overlay.className = 'modal'; overlay.style.cssText = 'display:block;z-index:3200;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:680px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2 style="white-space:nowrap;">Asistencia — ${c['Estudiante'] || ''}</h2>
            <span class="close" onclick="cerrarEditCit()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
                <button class="btn" style="background:#16a34a;color:white;white-space:nowrap;" onclick="guardarAsistencia(${indice},'Asistió')">Asistió</button>
                <button class="btn" style="background:#dc2626;color:white;" onclick="guardarAsistencia(${indice},'No asistió')">No asistió</button>
                <button class="btn" style="background:#7c3aed;color:white;" onclick="guardarAsistencia(${indice},'Reprogramada')">Reprogramada</button>
                <button class="btn btn-secondary" onclick="guardarAsistencia(${indice},'Pendiente')">Pendiente</button>
            </div>
            <div class="form-group">
                <label>Excusa (si no asistió)</label>
                <textarea id="citExcusa" rows="2" style="width:100%;">${(c['Excusa'] || '').replace(/</g, '&lt;')}</textarea>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
}
async function guardarAsistencia(indice, valor) {
    const el = document.getElementById('citExcusa');
    const excusa = el ? el.value.trim() : '';
    if (await actualizarCitacion(indice, { 'Asistencia': valor, 'Excusa': excusa })) {
        cerrarEditCit(); mostrarNotificacionToast('✅ Asistencia actualizada.');
    }
}

function editarAcuerdos(indice) {
    const c = datosCitaciones[indice]; if (!c) return;
    const ex = document.getElementById('modalEditCit'); if (ex) ex.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modalEditCit'; overlay.className = 'modal'; overlay.style.cssText = 'display:block;z-index:3200;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:640px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2 style="white-space:nowrap;">Acuerdos — ${c['Estudiante'] || ''}</h2>
            <span class="close" onclick="cerrarEditCit()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <div class="form-group">
                <label>Acuerdos firmados con el padre/tutor</label>
                <textarea id="citAcuerdos" rows="5" style="width:100%;">${(c['Acuerdos'] || '').replace(/</g, '&lt;')}</textarea>
            </div>
            <div style="display:flex;gap:10px;">
                <button class="btn btn-primary" onclick="guardarAcuerdos(${indice})">💾 Guardar</button>
                <button class="btn btn-secondary" onclick="cerrarEditCit()">Cancelar</button>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
}
async function guardarAcuerdos(indice) {
    const el = document.getElementById('citAcuerdos');
    const txt = el ? el.value.trim() : '';
    if (await actualizarCitacion(indice, { 'Acuerdos': txt })) {
        cerrarEditCit(); mostrarNotificacionToast('✅ Acuerdos guardados.');
    }
}

function editarCumplimiento(indice) {
    const c = datosCitaciones[indice]; if (!c) return;
    const ex = document.getElementById('modalEditCit'); if (ex) ex.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modalEditCit'; overlay.className = 'modal'; overlay.style.cssText = 'display:block;z-index:3200;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:680px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2 style="white-space:nowrap;">Cumplimiento — ${c['Estudiante'] || ''}</h2>
            <span class="close" onclick="cerrarEditCit()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            <p style="margin-bottom:12px;color:#666;">¿Se cumplieron los acuerdos?</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn" style="background:#16a34a;color:white;white-space:nowrap;" onclick="guardarCumplimiento(${indice},'Cumplido')">Cumplido</button>
                <button class="btn" style="background:#f59e0b;color:#1a1a1a;" onclick="guardarCumplimiento(${indice},'Parcial')">Parcial</button>
                <button class="btn" style="background:#dc2626;color:white;" onclick="guardarCumplimiento(${indice},'Incumplido')">Incumplido</button>
                <button class="btn btn-secondary" onclick="guardarCumplimiento(${indice},'Sin revisar')">Sin revisar</button>
            </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
}
async function guardarCumplimiento(indice, valor) {
    if (await actualizarCitacion(indice, { 'Cumplimiento': valor })) {
        cerrarEditCit(); mostrarNotificacionToast('✅ Cumplimiento actualizado.');
    }
}

// ----- Candidatos sugeridos a condicional (según el año anterior) -----
let _sugeridosCache = null; // { anio, mapa }
let _ultimosSugeridos = null; // { anio, uMG, uG, uT, candidatos } para exportar

// Año escolar inmediatamente anterior al activo (según ANIOS_DISPONIBLES)
function anioAnterior() {
    if (!Array.isArray(ANIOS_DISPONIBLES) || !ANIOS_DISPONIBLES.length) return null;
    const orden = ANIOS_DISPONIBLES.slice().sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    const idx = orden.indexOf(ANIO_ACTIVO);
    if (idx > 0) return orden[idx - 1];
    const previos = orden.filter(a => (parseInt(a, 10) || 0) < (parseInt(ANIO_ACTIVO, 10) || 0));
    return previos.length ? previos[previos.length - 1] : null;
}

// Agrupa incidencias y tardanzas del año anterior por estudiante (con caché)
async function cargarDatosAnioAnterior() {
    const anio = anioAnterior();
    if (!anio) return null;
    if (_sugeridosCache && _sugeridosCache.anio === anio) return _sugeridosCache;

    const tipoDe = (i) => (i['Tipo de falta'] || i['Tipo'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '');
    const nombreDe = (r) => (r['Nombre Estudiante'] || r.estudiante || '');
    const cursoDe = (r) => (r['Curso'] || r.curso || '');

    let inc = [], tar = [];
    if (CONFIG.urlIncidencias) inc = await cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias + '&anio=' + encodeURIComponent(anio)) || [];
    if (CONFIG.urlTardanzas) tar = await cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas + '&anio=' + encodeURIComponent(anio)) || [];

    const mapa = {};
    const ensure = (nombre, curso) => {
        const k = (nombre || '').toLowerCase().trim();
        if (!k) return null;
        if (!mapa[k]) mapa[k] = { nombre: nombre, curso: curso || '', leves: 0, graves: 0, muyGraves: 0, tardanzas: 0 };
        else if (!mapa[k].curso && curso) mapa[k].curso = curso;
        return mapa[k];
    };
    inc.forEach(i => {
        const m = ensure(nombreDe(i), cursoDe(i)); if (!m) return;
        const t = tipoDe(i);
        if (t === 'Leve') m.leves++;
        else if (t === 'Grave') m.graves++;
        else if (t === 'Muy Grave') m.muyGraves++;
    });
    tar.forEach(t => { const m = ensure(nombreDe(t), cursoDe(t)); if (m) m.tardanzas++; });

    _sugeridosCache = { anio, mapa };
    return _sugeridosCache;
}

function abrirSugeridosCondicional() {
    const anio = anioAnterior();
    const existente = document.getElementById('modalSugeridos');
    if (existente) existente.remove();

    const overlay = document.createElement('div');
    overlay.id = 'modalSugeridos';
    overlay.className = 'modal';
    overlay.style.cssText = 'display:block;z-index:2600;';
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:940px;">
        <div class="modal-header" style="background:linear-gradient(135deg, #059669 0%, #047857 100%);color:white;">
            <h2>💡 Candidatos a condicional</h2>
            <span class="close" onclick="document.getElementById('modalSugeridos').remove()" style="color:white;">&times;</span>
        </div>
        <div class="modal-body">
            ${anio ? `<p style="margin-bottom:14px;color:#555;">Según el comportamiento del año anterior (<strong>${anio}</strong>). Ajusta los umbrales y revisa los candidatos. La decisión de marcar es tuya.</p>
            <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px;">
                <div class="form-group" style="margin:0;"><label>Muy Graves ≥</label><input type="number" id="umbralMuyGraves" value="1" min="0" style="width:90px;"></div>
                <div class="form-group" style="margin:0;"><label>Graves ≥</label><input type="number" id="umbralGraves" value="3" min="0" style="width:90px;"></div>
                <div class="form-group" style="margin:0;"><label>Tardanzas ≥</label><input type="number" id="umbralTardanzas" value="10" min="0" style="width:90px;"></div>
                <button class="btn btn-primary" onclick="calcularSugeridos()">Calcular</button>
                <button class="btn btn-success" onclick="exportarSugeridosPDF()">📥 Exportar PDF</button>
            </div>
            <div id="sugeridosContent"><p style="text-align:center;color:#999;padding:24px;">⏳ Calculando...</p></div>`
            : `<p style="text-align:center;color:#999;padding:30px;">No hay un año escolar anterior con datos para generar sugerencias.</p>`}
        </div>
      </div>`;
    document.body.appendChild(overlay);
    if (anio) calcularSugeridos();
}

async function calcularSugeridos() {
    const cont = document.getElementById('sugeridosContent');
    if (!cont) return;
    cont.innerHTML = '<p style="text-align:center;color:#999;padding:24px;">⏳ Calculando...</p>';
    const uMG = parseInt(document.getElementById('umbralMuyGraves').value) || 0;
    const uG = parseInt(document.getElementById('umbralGraves').value) || 0;
    const uT = parseInt(document.getElementById('umbralTardanzas').value) || 0;

    try {
        const data = await cargarDatosAnioAnterior();
        if (!data) { cont.innerHTML = '<p style="text-align:center;color:#999;padding:24px;">No hay año anterior con datos.</p>'; return; }

        const candidatos = Object.values(data.mapa).filter(m =>
            (uMG > 0 && m.muyGraves >= uMG) ||
            (uG > 0 && m.graves >= uG) ||
            (uT > 0 && m.tardanzas >= uT)
        ).sort((a, b) => (b.muyGraves * 100 + b.graves * 10 + b.tardanzas) - (a.muyGraves * 100 + a.graves * 10 + a.tardanzas));

        _ultimosSugeridos = { anio: data.anio, uMG, uG, uT, candidatos };

        if (!candidatos.length) {
            cont.innerHTML = '<p style="text-align:center;color:#16a34a;padding:24px;">Ningún estudiante supera los umbrales indicados.</p>';
            return;
        }

        const filas = candidatos.map(m => {
            const nEsc = m.nombre.replace(/'/g, "\\'");
            const cEsc = (m.curso || '').replace(/'/g, "\\'");
            const yaCond = condicionalDe(m.nombre);
            const estado = yaCond ? (yaCond['Estado'] || yaCond.estado || 'Vigente') : null;
            const razones = [];
            if (uMG > 0 && m.muyGraves >= uMG) razones.push(`${m.muyGraves} muy graves`);
            if (uG > 0 && m.graves >= uG) razones.push(`${m.graves} graves`);
            if (uT > 0 && m.tardanzas >= uT) razones.push(`${m.tardanzas} tardanzas`);
            const accion = estado
                ? `<span style="color:#888;font-size:0.82em;">Ya: ${estado}</span>`
                : `<button class="btn btn-primary" style="padding:4px 12px;font-size:0.8em;margin:0;" onclick="abrirMarcarCondicional('${nEsc}','${cEsc}')">Marcar condicional</button>`;
            return `<tr>
                <td><strong>${m.nombre}</strong></td>
                <td>${m.curso || '-'}</td>
                <td style="text-align:center;">${m.leves}</td>
                <td style="text-align:center;color:#f97316;font-weight:600;">${m.graves}</td>
                <td style="text-align:center;color:#dc2626;font-weight:600;">${m.muyGraves}</td>
                <td style="text-align:center;">${m.tardanzas}</td>
                <td style="font-size:0.82em;color:#555;">${razones.join(', ')}</td>
                <td>${accion}</td>
            </tr>`;
        }).join('');

        cont.innerHTML = `
            <p style="margin-bottom:10px;color:#555;"><strong>${candidatos.length}</strong> candidato(s) según los umbrales.</p>
            <div class="table-container"><table>
                <thead><tr><th>Nombre</th><th>Curso</th><th>Leves</th><th>Graves</th><th>Muy Graves</th><th>Tardanzas</th><th>Motivo</th><th></th></tr></thead>
                <tbody>${filas}</tbody>
            </table></div>`;
    } catch (e) {
        console.error('Error al calcular sugeridos:', e);
        cont.innerHTML = '<p style="text-align:center;color:#dc3545;padding:24px;">No se pudo calcular. Intenta de nuevo.</p>';
    }
}

// Exporta a PDF la lista de candidatos a condicional (misma data de la tabla + encabezado estándar)
function exportarSugeridosPDF() {
    if (!_ultimosSugeridos || !Array.isArray(_ultimosSugeridos.candidatos) || !_ultimosSugeridos.candidatos.length) {
        avisoCondicional('Primero calcula la lista de candidatos.');
        return;
    }
    const { uMG, uG, uT, anio, candidatos } = _ultimosSugeridos;

    const razonesDe = (m) => {
        const r = [];
        if (uMG > 0 && m.muyGraves >= uMG) r.push(`${m.muyGraves} muy graves`);
        if (uG > 0 && m.graves >= uG) r.push(`${m.graves} graves`);
        if (uT > 0 && m.tardanzas >= uT) r.push(`${m.tardanzas} tardanzas`);
        return r.join(', ');
    };

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const startY = agregarEncabezadoCENSA(doc, `Candidatos a Condicional ${ANIO_ACTIVO || ''}`);

    const body = candidatos.map(m => [
        m.nombre,
        m.curso || '-',
        m.leves,
        m.graves,
        m.muyGraves,
        m.tardanzas,
        razonesDe(m)
    ]);

    doc.autoTable({
        startY: startY,
        head: [['Nombre', 'Curso', 'Leves', 'Graves', 'Muy Graves', 'Tardanzas', 'Motivo']],
        body: body,
        theme: 'grid',
        headStyles: { fillColor: [217, 119, 6] },
        styles: { fontSize: 9 },
        columnStyles: {
            2: { halign: 'center' },
            3: { halign: 'center' },
            4: { halign: 'center' },
            5: { halign: 'center' }
        }
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total de candidatos: ${candidatos.length}`, 14, finalY);
    if (anio) doc.text(`Referencia de faltas: año escolar ${anio}`, 14, finalY + 5);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 10);

    doc.save(`Candidatos_Condicional_${ANIO_ACTIVO || ''}_${new Date().toISOString().split('T')[0]}.pdf`);
}

function cerrarHistorialEstudiante() {
    const modal = document.getElementById('modalHistorialEstudiante');
    if (modal) {
        modal.remove();
    }
}

async function exportarHistorialPDF(nombreEstudiante) {
  try {
    // Buscar información del estudiante
    const estudiante = datosEstudiantes.find(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        return normalizarNombreCmp(nombre) === normalizarNombreCmp(nombreEstudiante);
    });
    
    if (!estudiante) {
        alert('Estudiante no encontrado');
        return;
    }
    
    const nombre = estudiante['Nombre Completo'] || estudiante.nombre || '';
    const curso = estudiante['Curso'] || estudiante.curso || '';
    
    // Recopilar toda la información
    const incidencias = datosIncidencias.filter(i => {
        const nom = i['Nombre Estudiante'] || i.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const tardanzas = datosTardanzas.filter(t => {
        const nom = t['Nombre Estudiante'] || t.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const reuniones = datosReuniones.filter(r => {
        if (!esAnioActivo(r)) return false;  // solo reuniones del año activo
        const nom = r['Nombre Estudiante'] || r.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });
    
    const contacto = datosContactos.find(c => {
        const nom = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
        return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
    });

    // Citaciones a padres del estudiante (año activo)
    const citacionesEst = (typeof datosCitaciones !== 'undefined' && Array.isArray(datosCitaciones))
        ? datosCitaciones.filter(c => {
            if (!esAnioActivo(c)) return false;
            const nom = c['Estudiante'] || c['Nombre Estudiante'] || c.estudiante || '';
            return normalizarNombreCmp(nom) === normalizarNombreCmp(nombreEstudiante);
        })
        : [];

    // Contar incidencias por tipo
    const incidenciasLeves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Leve';
    }).length;

    const incidenciasGraves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Grave';
    }).length;
    
    const incidenciasMuyGraves = incidencias.filter(i => {
        const tipo = i['Tipo'] || i['Tipo de falta'] || i['Tipo de Falta'] || i.tipoFalta || i.tipo || '';
        return tipo === 'Muy Grave';
    }).length;
    
    // Total de tardanzas (todas)
    const tardanzasTotales = tardanzas.length;
    
    // Inicializar PDF
    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('No se pudo generar el PDF: la librería de PDF no cargó. Verifica tu conexión y recarga la página (Ctrl+Shift+R).');
        return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Agregar encabezado institucional
    const startY = agregarEncabezadoCENSA(doc, `Historial Completo del Estudiante`);
    
    let yPos = startY + 5;
    
    // Información del estudiante
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105); // Verde institucional
    doc.text(nombre, 14, yPos);
    yPos += 6;
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    doc.text(`Curso: ${curso}`, 14, yPos);
    yPos += 8;
    
    // SECCIÓN: RESUMEN ESTADÍSTICO
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138); // Azul oscuro
    doc.text('RESUMEN ESTADÍSTICO', 14, yPos);
    yPos += 6;
    
    // Configuración de tarjetas (3 columnas x 2 filas)
    const anchoTarjeta = 62;
    const altoTarjeta = 18;
    const espacioEntreTarjetas = 3;
    const inicioPrimeraFila = yPos;
    const inicioSegundaFila = yPos + altoTarjeta + 4;
    
    // PRIMERA FILA
    // Tarjeta 1: Incidencias Totales
    doc.setFillColor(220, 53, 69); // Rojo
    doc.rect(14, inicioPrimeraFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text('Incidencias Totales', 14 + anchoTarjeta/2, inicioPrimeraFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(incidencias.length), 14 + anchoTarjeta/2, inicioPrimeraFila + 13, { align: 'center' });
    
    // Tarjeta 2: Tardanzas Totales
    doc.setFillColor(245, 158, 11); // Naranja
    doc.rect(14 + anchoTarjeta + espacioEntreTarjetas, inicioPrimeraFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Tardanzas Totales', 14 + anchoTarjeta + espacioEntreTarjetas + anchoTarjeta/2, inicioPrimeraFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(tardanzasTotales), 14 + anchoTarjeta + espacioEntreTarjetas + anchoTarjeta/2, inicioPrimeraFila + 13, { align: 'center' });
    
    // Tarjeta 3: Reuniones con Padres
    doc.setFillColor(59, 130, 246); // Azul
    doc.rect(14 + (anchoTarjeta + espacioEntreTarjetas) * 2, inicioPrimeraFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Reuniones con Padres', 14 + (anchoTarjeta + espacioEntreTarjetas) * 2 + anchoTarjeta/2, inicioPrimeraFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(reuniones.length), 14 + (anchoTarjeta + espacioEntreTarjetas) * 2 + anchoTarjeta/2, inicioPrimeraFila + 13, { align: 'center' });
    
    // SEGUNDA FILA
    // Tarjeta 4: Faltas Leves
    doc.setFillColor(34, 197, 94); // Verde
    doc.rect(14, inicioSegundaFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Faltas Leves', 14 + anchoTarjeta/2, inicioSegundaFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(incidenciasLeves), 14 + anchoTarjeta/2, inicioSegundaFila + 13, { align: 'center' });
    
    // Tarjeta 5: Faltas Graves
    doc.setFillColor(249, 115, 22); // Naranja oscuro
    doc.rect(14 + anchoTarjeta + espacioEntreTarjetas, inicioSegundaFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Faltas Graves', 14 + anchoTarjeta + espacioEntreTarjetas + anchoTarjeta/2, inicioSegundaFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(incidenciasGraves), 14 + anchoTarjeta + espacioEntreTarjetas + anchoTarjeta/2, inicioSegundaFila + 13, { align: 'center' });
    
    // Tarjeta 6: Faltas Muy Graves
    doc.setFillColor(220, 38, 38); // Rojo oscuro
    doc.rect(14 + (anchoTarjeta + espacioEntreTarjetas) * 2, inicioSegundaFila, anchoTarjeta, altoTarjeta, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Faltas Muy Graves', 14 + (anchoTarjeta + espacioEntreTarjetas) * 2 + anchoTarjeta/2, inicioSegundaFila + 5, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(incidenciasMuyGraves), 14 + (anchoTarjeta + espacioEntreTarjetas) * 2 + anchoTarjeta/2, inicioSegundaFila + 13, { align: 'center' });
    
    yPos = inicioSegundaFila + altoTarjeta + 10;
    doc.setTextColor(0, 0, 0);
    
    // SECCIÓN: INFORMACIÓN DE CONTACTO
    if (yPos > 240) {
        doc.addPage();
        yPos = 20;
    }
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('INFORMACIÓN DE CONTACTO', 14, yPos);
    yPos += 6;
    
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    
    if (contacto) {
        const nombrePadre = String(contacto['Nombre Padre'] || contacto.nombrePadre || 'No registrado');
        const telPadre = String(contacto['Contacto Padre'] || contacto.telPadre || 'Sin teléfono');
        const nombreMadre = String(contacto['Nombre Madre'] || contacto.nombreMadre || 'No registrado');
        const telMadre = String(contacto['Contacto Madre'] || contacto.telMadre || 'Sin teléfono');
        const telEmergencia = String(contacto['Contacto Emergencia'] || contacto.telEmergencia || 'No registrado');
        
        doc.setFont('helvetica', 'bold');
        doc.text('Padre:', 14, yPos);
        doc.setFont('helvetica', 'normal');
        doc.text(`${nombrePadre} - Tel: ${telPadre}`, 28, yPos);
        yPos += 5;
        
        doc.setFont('helvetica', 'bold');
        doc.text('Madre:', 14, yPos);
        doc.setFont('helvetica', 'normal');
        doc.text(`${nombreMadre} - Tel: ${telMadre}`, 28, yPos);
        yPos += 5;
        
        doc.setFont('helvetica', 'bold');
        doc.text('Emergencia:', 14, yPos);
        doc.setFont('helvetica', 'normal');
        doc.text(telEmergencia, 38, yPos);
        yPos += 8;
    } else {
        doc.setTextColor(245, 158, 11);
        doc.text('Sin contactos registrados', 14, yPos);
        yPos += 8;
        doc.setTextColor(0, 0, 0);
    }
    
    // SECCIÓN: LÍNEA DE TIEMPO
    // Combinar todos los eventos
    let eventos = [];
    
    incidencias.forEach(inc => {
        eventos.push({
            fecha: new Date(inc['Fecha y Hora'] || inc['Fecha'] || inc.fecha || ''),
            tipo: 'incidencia',
            titulo: inc['Tipo de Conducta'] || inc.tipoConducta || 'Incidencia',
            descripcion: inc['Descripción'] || inc.descripcion || '',
            gravedad: inc['Tipo'] || inc['Tipo de falta'] || inc['Tipo de Falta'] || inc.tipoFalta || inc.tipo || 'Sin clasificar',
            docente: inc['Docente'] || inc['Docente que Reporta'] || inc.docenteReporta || inc.docente || 'No especificado'
        });
    });
    
    tardanzas.forEach(tard => {
        eventos.push({
            fecha: new Date(tard['Fecha'] || tard.fecha || ''),
            tipo: 'tardanza',
            titulo: 'Tardanza',
            descripcion: 'Llegada tardía',
            motivo: tard['Motivo'] || tard.motivo || ''
        });
    });
    
    reuniones.forEach(reun => {
        eventos.push({
            fecha: new Date(reun['Fecha y Hora'] || reun['Fecha'] || reun.fecha || ''),
            tipo: 'reunion',
            titulo: 'Reunión con Padres',
            descripcion: reun['Motivo'] || reun.motivo || '',
            asistio: leerAsistio(reun) ? 'Sí' : 'No',
            acuerdos: reun['Acuerdos Establecidos'] || reun['Acuerdos'] || reun.acuerdos || ''
        });
    });
    
    citacionesEst.forEach(cit => {
        eventos.push({
            fecha: new Date(cit['Fecha de la cita'] || cit['Fecha de citación'] || ''),
            tipo: 'citacion',
            titulo: 'Citación a Padres',
            descripcion: cit['Motivo'] || '',
            asistio: cit['Asistencia'] || 'Pendiente',
            acuerdos: cit['Acuerdos'] || '',
            cumplimiento: cit['Cumplimiento'] || 'Sin revisar',
            excusa: cit['Excusa'] || ''
        });
    });
    
    // Agrupar por categoría (Citaciones, Reuniones, Tardanzas, Incidencias),
    // cada grupo ordenado por fecha (más reciente primero).
    const _ordenGrupos = [
        { tipo: 'citacion',   label: 'CITACIONES A PADRES' },
        { tipo: 'reunion',    label: 'REUNIONES CON PADRES' },
        { tipo: 'tardanza',   label: 'TARDANZAS' },
        { tipo: 'incidencia', label: 'INCIDENCIAS' }
    ];
    const eventosAgrupados = [];
    _ordenGrupos.forEach(g => {
        const delGrupo = eventos.filter(e => e.tipo === g.tipo).sort((a, b) => b.fecha - a.fecha);
        if (delGrupo.length) {
            eventosAgrupados.push({ __header: g.label });
            delGrupo.forEach(e => eventosAgrupados.push(e));
        }
    });

    if (yPos > 230) {
        doc.addPage();
        yPos = 20;
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 58, 138);
    doc.text('HISTORIAL POR CATEGORÍAS', 14, yPos);
    yPos += 6;

    doc.setTextColor(0, 0, 0);

    if (eventos.length === 0) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text('No hay eventos registrados', 14, yPos);
    } else {
        eventosAgrupados.forEach((evento, index) => {
            // Encabezado de grupo/categoría
            if (evento.__header) {
                if (yPos > 250) { doc.addPage(); yPos = 20; }
                yPos += 3;
                doc.setFontSize(10);
                doc.setFont('helvetica', 'bold');
                doc.setTextColor(30, 58, 138);
                doc.text(evento.__header, 14, yPos);
                doc.setDrawColor(30, 58, 138);
                doc.setLineWidth(0.4);
                doc.line(14, yPos + 1.5, 196, yPos + 1.5);
                yPos += 7;
                doc.setTextColor(0, 0, 0);
                return;
            }
            // Verificar espacio en página
            if (yPos > 260) {
                doc.addPage();
                yPos = 20;
            }
            
            const fechaTexto = (evento.fecha && !isNaN(evento.fecha)) ? evento.fecha.toLocaleDateString('es-DO', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            }) : 'Sin fecha';
            
            // Icono y color según tipo
            let icono = '';
            let colorFondo = [0, 0, 0];
            
            if (evento.tipo === 'incidencia') {
                icono = 'INCIDENCIA';
                if (evento.gravedad === 'Muy Grave') {
                    colorFondo = [220, 38, 38]; // Rojo
                } else if (evento.gravedad === 'Grave') {
                    colorFondo = [249, 115, 22]; // Naranja
                } else {
                    colorFondo = [34, 197, 94]; // Verde (Leve)
                }
            } else if (evento.tipo === 'tardanza') {
                icono = 'TARDANZA';
                colorFondo = [245, 158, 11]; // Naranja
            } else if (evento.tipo === 'citacion') {
                icono = 'CITACIÓN';
                colorFondo = [124, 58, 237]; // Morado
            } else {
                icono = 'REUNIÓN';
                colorFondo = [59, 130, 246]; // Azul
            }
            
            // Fondo de la etiqueta
            doc.setFillColor(colorFondo[0], colorFondo[1], colorFondo[2]);
            doc.rect(14, yPos - 3, 30, 5, 'F');
            
            // Texto de la etiqueta
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(7);
            doc.setFont('helvetica', 'bold');
            doc.text(icono, 29, yPos, { align: 'center' });
            
            // Fecha
            doc.setTextColor(100, 100, 100);
            doc.setFontSize(8);
            doc.setFont('helvetica', 'normal');
            doc.text(fechaTexto, 46, yPos);
            yPos += 5;
            
            // Título del evento
            doc.setTextColor(0, 0, 0);
            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            const tituloLineas = doc.splitTextToSize(evento.titulo, 180);
            doc.text(tituloLineas, 14, yPos);
            yPos += tituloLineas.length * 4;
            
            // Descripción
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            const descripcionLineas = doc.splitTextToSize(evento.descripcion, 180);
            doc.text(descripcionLineas, 14, yPos);
            yPos += descripcionLineas.length * 4;
            
            // Detalles adicionales según tipo
            if (evento.tipo === 'incidencia') {
                doc.setTextColor(100, 100, 100);
                doc.text(`Tipo de Falta: ${evento.gravedad} | Docente: ${evento.docente}`, 14, yPos);
                yPos += 4;
            } else if (evento.tipo === 'tardanza' && evento.motivo) {
                doc.setTextColor(100, 100, 100);
                doc.text(`Motivo: ${evento.motivo}`, 14, yPos);
                yPos += 4;
            } else if (evento.tipo === 'reunion') {
                doc.setTextColor(100, 100, 100);
                doc.text(`Asistió: ${evento.asistio === 'Sí' ? 'Sí' : 'No'}`, 14, yPos);
                yPos += 4;
                if (evento.acuerdos) {
                    const acuerdosLineas = doc.splitTextToSize(`Acuerdos: ${evento.acuerdos}`, 180);
                    doc.text(acuerdosLineas, 14, yPos);
                    yPos += acuerdosLineas.length * 4;
                }
            } else if (evento.tipo === 'citacion') {
                doc.setTextColor(100, 100, 100);
                doc.text(`Asistencia: ${evento.asistio} | Cumplimiento: ${evento.cumplimiento || 'Sin revisar'}`, 14, yPos);
                yPos += 4;
                if (evento.excusa) {
                    const excusaLineas = doc.splitTextToSize(`Excusa: ${evento.excusa}`, 180);
                    doc.text(excusaLineas, 14, yPos);
                    yPos += excusaLineas.length * 4;
                }
            }
            
            // Línea separadora
            doc.setDrawColor(220, 220, 220);
            doc.setLineWidth(0.3);
            doc.line(14, yPos + 1, 196, yPos + 1);
            yPos += 6;
            
            doc.setTextColor(0, 0, 0);
        });
    }
    
    // SECCIÓN: COMPARATIVA POR AÑO ESCOLAR (gráfico de evolución por año)
    // Best-effort con límite de tiempo: si la descarga por año se demora,
    // se omite la comparativa y el PDF se genera igual (no se bloquea la descarga).
    try {
        const limiteTiempo = new Promise((resolve) => setTimeout(() => resolve('__timeout__'), 6000));
        const datosComparativa = await Promise.race([obtenerComparativaAnual(nombreEstudiante), limiteTiempo]);
        if (datosComparativa !== '__timeout__') {
            yPos = dibujarComparativaAnualPDF(doc, datosComparativa, yPos + 4);
        } else {
            console.warn('Comparativa anual omitida (tardó demasiado); el PDF se genera sin ella.');
        }
    } catch (e) {
        console.error('No se pudo incluir la comparativa anual en el PDF:', e);
    }
    
    // Pie de página con fecha de generación
    const totalPaginas = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPaginas; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text(
            `Generado el ${new Date().toLocaleDateString('es-DO')} - Página ${i} de ${totalPaginas}`,
            105,
            285,
            { align: 'center' }
        );
    }
    
    // Guardar PDF
    const nombreArchivo = nombre.replace(/ /g, '_');
    doc.save(`Historial_Completo_${nombreArchivo}_${new Date().toISOString().split('T')[0]}.pdf`);
  } catch (err) {
    console.error('Error al generar el PDF del historial:', err);
    alert('No se pudo generar el PDF del historial.\n\nDetalle del error: ' + (err && err.message ? err.message : err));
  }
}

function exportarTodo() {
    const wb = XLSX.utils.book_new();
    if (datosIncidencias.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosIncidencias);
        XLSX.utils.book_append_sheet(wb, ws, "Incidencias");
    }
    if (datosTardanzas.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosTardanzas);
        XLSX.utils.book_append_sheet(wb, ws, "Tardanzas");
    }
    if (datosContactos.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosContactos);
        XLSX.utils.book_append_sheet(wb, ws, "Contactos");
    }
    if (datosEstudiantes.length > 0) {
        const ws = XLSX.utils.json_to_sheet(datosEstudiantes);
        XLSX.utils.book_append_sheet(wb, ws, "Estudiantes");
    }
    XLSX.writeFile(wb, `Reporte_Completo_CENSA_${new Date().toISOString().split('T')[0]}.xlsx`);
}


// ==================
// FUNCIONES AUXILIARES
// ==================
function mostrarAlerta(id, mensaje, tipo = 'success') {
    const alerta = document.getElementById(id);
    if (alerta) {
        alerta.textContent = mensaje;
        alerta.className = tipo === 'info' ? 'alert alert-info' : 'alert alert-success';
        alerta.style.display = 'block';
        setTimeout(() => alerta.style.display = 'none', tipo === 'info' ? 8000 : 4000);
    }
}

async function enviarGoogleSheets(url, datos, accion = 'agregar', indice = null) {
    if (!url) {
        console.log('URL no configurada');
        return;
    }
    
    try {
        // Extraer hoja de la URL
        const hojaMatch = url.match(/[?&]hoja=([^&]+)/);
        const hoja = hojaMatch ? hojaMatch[1] : '';

        // Construir objeto con todos los parámetros
        const payload = { hoja };
        if (accion === 'actualizar' && indice !== null) {
            payload.accion = 'actualizar';
            // Preferir la FILA REAL de la hoja (_fila) para actualizar el registro
            // correcto aunque la lista se haya cargado filtrada por año.
            const filaReal = (datos && datos._fila != null && !isNaN(parseInt(datos._fila)))
                ? (parseInt(datos._fila) - 2)
                : indice;
            payload.indice = filaReal;
        }
        for (const key in datos) {
            if (key === '_fila') continue; // campo interno: no es una columna de la hoja
            payload[key] = datos[key];
        }

        // Enviar como parámetros en la URL (GET con datos) — evita el problema
        // del redirect de Apps Script que borra el body en POST no-cors
        const urlConParams = url.split('?')[0] + '?' + new URLSearchParams(payload).toString();

        // GET es más fiable que POST con no-cors en Apps Script
        const response = await fetch(urlConParams);
        
        console.log(`✅ ${accion === 'actualizar' ? 'Registro actualizado' : 'Registro guardado'}`);
    } catch (error) {
        console.error('❌ Error al enviar a Google Sheets (sin conexión):', error);
        guardarEnColaOffline(url, datos, accion, indice);
    }
}

// Sistema de sincronización offline
function guardarEnColaOffline(url, datos, accion, indice) {
    // Obtener cola existente
    let cola = JSON.parse(localStorage.getItem('colaOffline') || '[]');
    
    // Agregar nuevo registro a la cola
    cola.push({
        id: Date.now(),
        url: url,
        datos: datos,
        accion: accion,
        indice: indice,
        timestamp: new Date().toISOString()
    });
    
    // Guardar cola actualizada
    localStorage.setItem('colaOffline', JSON.stringify(cola));
    
    console.log('📱 Registro guardado offline. Pendientes:', cola.length);
    
    // Actualizar badge de pendientes
    actualizarBadgePendientes();
    
    // Mostrar notificación
    mostrarNotificacionOffline(cola.length);
}

function actualizarBadgePendientes() {
    const cola = JSON.parse(localStorage.getItem('colaOffline') || '[]');
    const cantidad = cola.length;
    
    // Buscar o crear badge de pendientes
    let badge = document.getElementById('badgePendientes');
    
    if (cantidad > 0) {
        if (!badge) {
            // Crear badge si no existe
            badge = document.createElement('div');
            badge.id = 'badgePendientes';
            badge.style.cssText = `
                position: fixed;
                top: 70px;
                right: 20px;
                background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
                color: white;
                padding: 10px 15px;
                border-radius: 20px;
                font-weight: bold;
                font-size: 0.9em;
                box-shadow: 0 4px 12px rgba(245, 158, 11, 0.4);
                z-index: 10000;
                cursor: pointer;
                animation: pulse 2s infinite;
            `;
            badge.onclick = sincronizarAhora;
            document.body.appendChild(badge);
            
            // Agregar animación
            if (!document.getElementById('badgeAnimation')) {
                const style = document.createElement('style');
                style.id = 'badgeAnimation';
                style.textContent = `
                    @keyframes pulse {
                        0%, 100% { transform: scale(1); }
                        50% { transform: scale(1.05); }
                    }
                `;
                document.head.appendChild(style);
            }
        }
        badge.textContent = `⚠️ ${cantidad} registro${cantidad > 1 ? 's' : ''} pendiente${cantidad > 1 ? 's' : ''}`;
        badge.style.display = 'block';
    } else {
        if (badge) badge.style.display = 'none';
    }
}

function mostrarNotificacionOffline(cantidad) {
    const mensaje = `📱 Sin conexión. ${cantidad} registro${cantidad > 1 ? 's' : ''} guardado${cantidad > 1 ? 's' : ''} localmente. Se sincronizarán automáticamente cuando haya internet.`;
    
    // Crear notificación temporal
    const notif = document.createElement('div');
    notif.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: #f59e0b;
        color: white;
        padding: 15px 25px;
        border-radius: 10px;
        font-weight: 600;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        z-index: 10001;
        max-width: 90%;
        text-align: center;
    `;
    notif.textContent = mensaje;
    document.body.appendChild(notif);
    
    // Quitar después de 5 segundos
    setTimeout(() => {
        notif.remove();
    }, 5000);
}

async function sincronizarRegistrosPendientes() {
    // Evitar ejecuciones concurrentes que reenviarían el mismo registro varias veces
    if (window._sincronizandoCola) return;
    window._sincronizandoCola = true;
    try {
    const cola = JSON.parse(localStorage.getItem('colaOffline') || '[]');

    if (cola.length === 0) return;
    
    console.log(`🔄 Iniciando sincronización de ${cola.length} registros pendientes...`);
    
    let sincronizados = 0;
    let fallidos = [];
    
    for (const registro of cola) {
        try {
            const esFiltradaPorAnio = /hoja=(Incidencias|Tardanzas|Reuniones)/.test(registro.url || '');
            const tieneFilaReal = !!(registro.datos && registro.datos._fila != null);

            // Actualización pendiente en una hoja filtrada por año pero SIN fila real:
            // es un registro viejo cuyo índice ya no es fiable. Se descarta para no
            // recrear duplicados ni sobrescribir la fila equivocada.
            if (registro.accion === 'actualizar' && esFiltradaPorAnio && !tieneFilaReal) {
                console.warn('⏭️ Actualización pendiente descartada (sin fila real, evita duplicado):', registro.id);
                continue; // no se reenvía y no vuelve a la cola
            }

            const formData = new URLSearchParams();

            if (registro.accion === 'actualizar' && registro.indice !== null) {
                formData.append('accion', 'actualizar');
                const filaReal = (tieneFilaReal && !isNaN(parseInt(registro.datos._fila)))
                    ? (parseInt(registro.datos._fila) - 2)
                    : registro.indice;
                formData.append('indice', filaReal);
            }

            for (const key in registro.datos) {
                if (key === '_fila') continue; // campo interno, no es columna
                formData.append(key, registro.datos[key]);
            }

            const response = await fetch(registro.url, {
                method: 'POST',
                body: formData
            });

            sincronizados++;
            console.log(`✅ Registro ${registro.id} sincronizado`);

        } catch (error) {
            console.error(`❌ Error al sincronizar registro ${registro.id}:`, error);
            fallidos.push(registro);
        }
    }
    
    // Actualizar cola (solo dejar los fallidos)
    localStorage.setItem('colaOffline', JSON.stringify(fallidos));
    
    // Actualizar badge
    actualizarBadgePendientes();
    
    // Notificar resultado
    if (sincronizados > 0) {
        mostrarNotificacionSincronizado(sincronizados);
    }

    console.log(`✅ Sincronización completada: ${sincronizados} exitosos, ${fallidos.length} pendientes`);
    } finally {
        window._sincronizandoCola = false;
    }
}

function mostrarNotificacionSincronizado(cantidad) {
    const mensaje = `✅ ${cantidad} registro${cantidad > 1 ? 's' : ''} sincronizado${cantidad > 1 ? 's' : ''} con Google Sheets`;
    
    const notif = document.createElement('div');
    notif.style.cssText = `
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: #10b981;
        color: white;
        padding: 15px 25px;
        border-radius: 10px;
        font-weight: 600;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        z-index: 10001;
        max-width: 90%;
        text-align: center;
    `;
    notif.textContent = mensaje;
    document.body.appendChild(notif);
    
    setTimeout(() => {
        notif.remove();
    }, 4000);
}

function sincronizarAhora() {
    if (confirm('¿Deseas sincronizar ahora los registros pendientes?')) {
        sincronizarRegistrosPendientes();
    }
}

// Detectar cuando vuelve la conexión
window.addEventListener('online', () => {
    console.log('🌐 Conexión restaurada. Sincronizando...');
    sincronizarRegistrosPendientes();
});

// Verificar pendientes al cargar
window.addEventListener('load', () => {
    actualizarBadgePendientes();
});

// Función para enviar múltiples registros de una vez (MASIVO)
async function enviarGoogleSheetsMasivo(url, arrayDatos) {
    if (!url || !arrayDatos || arrayDatos.length === 0) return;
    
    try {
        const hojaMatch = url.match(/[?&]hoja=([^&]+)/);
        const hoja = hojaMatch ? hojaMatch[1] : '';

        const urlConParams = url.split('?')[0] + '?' + new URLSearchParams({
            hoja: hoja,
            bulk: 'true',
            data: JSON.stringify(arrayDatos)
        }).toString();

        // GET es más fiable que POST con no-cors en Apps Script
        const response = await fetch(urlConParams);
        
        console.log(`${arrayDatos.length} registros enviados masivamente a Google Sheets`);
        return true;
    } catch (error) {
        console.error('Error al enviar datos masivos:', error);
        return false;
    }
}

function cargarDatosEjemplo() {
    datosEstudiantes = [
        {nombre: 'Ana María Pérez', curso: '3roA'},
        {nombre: 'Juan Carlos Rodríguez', curso: '3roA'},
        {nombre: 'María Fernández', curso: '4toB'}
    ];
}
// =====================================================
// FUNCIONES PARA EXPORTAR A PDF CON ENCABEZADO CENSA
// Agregar estas funciones al archivo app.js
// =====================================================

// Función helper para agregar encabezado CENSA a los PDFs
function agregarEncabezadoCENSA(doc, tipoReporte) {
    // Logo del Politécnico Nuestra Señora de la Altagracia en base64
    const logoBase64 = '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';
    
    // Obtener dimensiones de página
    const anchoTotal = doc.internal.pageSize.getWidth();
    const centroX = anchoTotal / 2;
    
    // Fondo blanco
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, anchoTotal, 40, 'F');
    
    // Agregar logo pequeño a la izquierda
    try {
        doc.addImage(logoBase64, 'JPEG', 10, 5, 20, 20);
    } catch (error) {
        console.log('Error al cargar logo:', error);
    }
    
    // Colores institucionales
    const azulOscuro = [30, 58, 138]; // Azul del encabezado
    const verde = [76, 175, 80]; // Verde de MINERD
    
    // Título principal en azul oscuro - TEXTO PEQUEÑO Y DESPLAZADO A LA DERECHA
    doc.setTextColor(azulOscuro[0], azulOscuro[1], azulOscuro[2]);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('POLITECNICO NUESTRA SEÑORA DE LA ALTAGRACIA', centroX + 5, 9, { align: 'center' });
    
    // Subtítulo en verde - TEXTO PEQUEÑO
    doc.setTextColor(verde[0], verde[1], verde[2]);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('MINERD-Red de Escuelas Salesianas (FMA)', centroX + 5, 15, { align: 'center' });
    
    // Unidad de Gestión en negro - TEXTO PEQUEÑO
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Unidad de Gestión de la Convivencia', centroX + 5, 21, { align: 'center' });
    
    // Línea separadora azul
    doc.setDrawColor(azulOscuro[0], azulOscuro[1], azulOscuro[2]);
    doc.setLineWidth(0.5);
    doc.line(10, 28, anchoTotal - 10, 28);
    
    // Tipo de reporte en azul - TEXTO PEQUEÑO
    doc.setTextColor(azulOscuro[0], azulOscuro[1], azulOscuro[2]);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(tipoReporte, centroX, 35, { align: 'center' });
    
    // Restablecer color de texto a negro
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    
    return 42; // Posición Y donde comienza el contenido
}


// Exportar Incidencias a PDF
function exportarIncidenciasPDF() {
    if (datosIncidencias.length === 0) {
        alert('No hay incidencias para exportar');
        return;
    }
    
    // Obtener valores de búsqueda/filtros
    const buscar = document.getElementById('buscarInc').value.toLowerCase().trim();
    const cursoFiltro = document.getElementById('filtrarCursoInc').value;
    const tipoFiltro = document.getElementById('filtrarTipo').value;
    
    // Si hay filtros activos, usar solo las incidencias filtradas
    let incidenciasAExportar = datosIncidencias;
    
    if (buscar || (cursoFiltro && cursoFiltro !== 'Todos los cursos') || (tipoFiltro && tipoFiltro !== 'Todos los tipos')) {
        incidenciasAExportar = datosIncidencias.filter(inc => {
            const estudiante = (inc['Nombre Estudiante'] || inc.estudiante || '').toLowerCase();
            const cursoInc = inc['Curso'] || inc.curso || '';
            const tipoFalta = inc['Tipo de falta'] || inc.tipoFalta || '';
            
            const matchNombre = !buscar || estudiante.includes(buscar);
            const matchCurso = !cursoFiltro || cursoFiltro === 'Todos los cursos' || cursoInc === cursoFiltro;
            const matchTipo = !tipoFiltro || tipoFiltro === 'Todos los tipos' || tipoFalta === tipoFiltro;
            return matchNombre && matchCurso && matchTipo;
        });
    }
    
    if (incidenciasAExportar.length === 0) {
        alert('No hay incidencias que coincidan con la búsqueda');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape'); // Horizontal para más columnas
    
    // Agregar encabezado
    let titulo = 'Reporte de Incidencias';
    if (buscar) {
        titulo += ` - ${buscar.charAt(0).toUpperCase() + buscar.slice(1)}`;
    }
    const startY = agregarEncabezadoCENSA(doc, titulo);
    
    // Preparar datos para la tabla con textos completos
    const tableData = incidenciasAExportar.map(inc => [
        inc['Fecha y Hora'] ? new Date(inc['Fecha y Hora']).toLocaleDateString('es-DO') : '-',
        inc['Nombre Estudiante'] || inc.estudiante || '-',
        inc['Curso'] || inc.curso || '-',
        inc['Tipo de falta'] || inc.tipoFalta || '-',
        inc['Docente'] || inc.docente || '-',
        inc['Descripción'] || inc.descripcion || '-',
        inc['Acciones Docente'] || inc.acciones || '-',
        inc['Seguimiento UGC'] || inc.seguimiento || '-'
    ]);
    
    // Agregar tabla
    doc.autoTable({
        startY: startY,
        head: [['Fecha', 'Estudiante', 'Curso', 'Tipo', 'Docente', 'Descripción', 'Acciones', 'Seguimiento']],
        body: tableData,
        theme: 'grid',
        headStyles: { 
            fillColor: [30, 58, 138], 
            fontSize: 8,
            fontStyle: 'bold'
        },
        styles: { 
            fontSize: 7, 
            cellPadding: 3,
            overflow: 'linebreak',
            cellWidth: 'wrap'
        },
        columnStyles: {
            0: { cellWidth: 22 },   // Fecha
            1: { cellWidth: 35 },   // Estudiante
            2: { cellWidth: 18 },   // Curso
            3: { cellWidth: 20 },   // Tipo
            4: { cellWidth: 32 },   // Docente
            5: { cellWidth: 55 },   // Descripción
            6: { cellWidth: 45 },   // Acciones
            7: { cellWidth: 45 }    // Seguimiento
        }
    });
    
    // Pie de página con info
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total de incidencias: ${incidenciasAExportar.length}`, 14, finalY);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 5);
    
    // Nombre del archivo
    let nombreArchivo = 'Incidencias_CENSA';
    if (buscar) {
        nombreArchivo += `_${buscar.replace(/ /g, '_')}`;
    }
    nombreArchivo += `_${new Date().toISOString().split('T')[0]}.pdf`;
    
    doc.save(nombreArchivo);
}

// Exportar Tardanzas a PDF
function exportarTardanzasPDF() {
    if (datosTardanzas.length === 0) {
        alert('No hay tardanzas para exportar');
        return;
    }
    
    // Obtener valores de búsqueda y filtros
    const buscar = document.getElementById('buscarTard').value.toLowerCase().trim();
    const cursoFiltro = document.getElementById('filtrarCursoTard').value;
    const mesFiltro = document.getElementById('filtrarMesTard').value.toLowerCase();
    
    // Filtrar tardanzas según filtros activos
    let tardanzasAExportar = datosTardanzas;
    const filtroTardanzas = document.querySelector('input[name="filtroTardanzas"]:checked')?.value || 'todas';

    if (buscar || cursoFiltro || mesFiltro) {
        tardanzasAExportar = datosTardanzas.filter(t => {
            const estudiante = (t['Nombre Estudiante'] || t.estudiante || '').toLowerCase();
            const cursoT = t['Curso'] || t.curso || '';
            const mesT = (t['Mes'] || t.mes || '').toLowerCase();
            
            const matchNombre = !buscar || estudiante.includes(buscar);
            const matchCurso = !cursoFiltro || cursoT === cursoFiltro;
            const matchMes = !mesFiltro || mesT === mesFiltro;
            
            return matchNombre && matchCurso && matchMes;
        });
    }

    // Aplicar filtro de acumulado >10: genera PDF consolidado (una fila por estudiante)
    if (filtroTardanzas === 'mas10') {
        const acumulado = {};
        tardanzasAExportar.forEach(t => {
            const est = t['Nombre Estudiante'] || t.estudiante || '';
            const cur = t['Curso'] || t.curso || '';
            if (!acumulado[est]) acumulado[est] = { estudiante: est, curso: cur, total: 0 };
            acumulado[est].total++;
        });
        const conMas10 = Object.values(acumulado).filter(e => e.total > 12)
            .sort((a, b) => b.total - a.total);

        if (conMas10.length === 0) {
            alert('No hay estudiantes con más de 12 tardanzas acumuladas');
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const startY = agregarEncabezadoCENSA(doc, 'Reporte — Estudiantes con Más de 12 Tardanzas Acumuladas');

        doc.autoTable({
            startY: startY,
            head: [['#', 'Estudiante', 'Curso', 'Total Acumulado', 'Nota']],
            body: conMas10.map((e, i) => [
                i + 1,
                e.estudiante,
                e.curso,
                e.total,
                ['6toA','6toB','6toC'].includes(e.curso) ? 'No aplica' : ''
            ]),
            theme: 'grid',
            headStyles: { fillColor: [220, 38, 38] },
            styles: { fontSize: 9 },
            columnStyles: {
                0: { cellWidth: 12 },
                1: { cellWidth: 75 },
                2: { cellWidth: 25 },
                3: { cellWidth: 35, halign: 'center', fontStyle: 'bold' },
                4: { cellWidth: 30, halign: 'center', fontStyle: 'italic', textColor: [107, 114, 128] }
            }
        });

        const fecha = new Date().toISOString().split('T')[0];
        doc.save(`Tardanzas_Acumuladas_Mas12_${fecha}.pdf`);
        return;
    }
    
    if (tardanzasAExportar.length === 0) {
        alert('No hay tardanzas que coincidan con los filtros aplicados');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Título personalizado según filtros
    let titulo = 'Reporte de Tardanzas';
    const filtrosActivos = [];
    if (filtroTardanzas === 'mas10') filtrosActivos.push('Más de 12 tardanzas acumuladas');
    if (cursoFiltro) filtrosActivos.push(cursoFiltro);
    if (mesFiltro) filtrosActivos.push(mesFiltro.charAt(0).toUpperCase() + mesFiltro.slice(1));
    if (buscar) filtrosActivos.push(buscar.charAt(0).toUpperCase() + buscar.slice(1));
    
    if (filtrosActivos.length > 0) {
        titulo += ` - ${filtrosActivos.join(' / ')}`;
    }
    
    const startY = agregarEncabezadoCENSA(doc, titulo);
    
    // Agrupar por estudiante y mes
    const agrupadoPorEstudiante = {};
    tardanzasAExportar.forEach(t => {
        const estudiante = t['Nombre Estudiante'] || t.estudiante || '';
        const mes = t['Mes'] || t.mes || '';
        const año = t['Año'] || t.año || '';
        const fecha = t['Fecha'] || t.fecha || '';
        
        if (!agrupadoPorEstudiante[estudiante]) {
            agrupadoPorEstudiante[estudiante] = {};
        }
        
        const keyMes = `${mes} ${año}`;
        if (!agrupadoPorEstudiante[estudiante][keyMes]) {
            agrupadoPorEstudiante[estudiante][keyMes] = {
                curso: t['Curso'] || t.curso || '',
                fechas: [],
                total: 0
            };
        }
        
        agrupadoPorEstudiante[estudiante][keyMes].fechas.push(fecha);
        agrupadoPorEstudiante[estudiante][keyMes].total++;
    });
    
    // Preparar datos para tabla
    const tableData = [];
    Object.keys(agrupadoPorEstudiante).forEach(estudiante => {
        const meses = agrupadoPorEstudiante[estudiante];
        Object.keys(meses).forEach(mes => {
            const info = meses[mes];
            tableData.push([
                estudiante,
                info.curso,
                mes,
                info.total,
                info.fechas.map(f => new Date(f).toLocaleDateString('es-DO')).join(', ')
            ]);
        });
    });
    
    doc.autoTable({
        startY: startY,
        head: [['Estudiante', 'Curso', 'Mes', 'Total', 'Fechas']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [44, 90, 160] },
        styles: { fontSize: 8 },
        columnStyles: {
            0: { cellWidth: 50 },
            1: { cellWidth: 20 },
            2: { cellWidth: 35 },
            3: { cellWidth: 15 },
            4: { cellWidth: 70 }
        }
    });
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    const indicadorFiltros = (buscar || cursoFiltro || mesFiltro) ? ' (filtradas)' : '';
    doc.text(`Total de tardanzas: ${tardanzasAExportar.length}${indicadorFiltros}`, 14, finalY);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 5);
    
    // Nombre de archivo con filtros
    let nombreArchivo = 'Tardanzas_CENSA';
    if (cursoFiltro) {
        nombreArchivo += `_${cursoFiltro}`;
    }
    if (mesFiltro) {
        nombreArchivo += `_${mesFiltro.charAt(0).toUpperCase() + mesFiltro.slice(1)}`;
    }
    if (buscar) {
        nombreArchivo += `_${buscar.replace(/ /g, '_')}`;
    }
    nombreArchivo += `_${new Date().toISOString().split('T')[0]}.pdf`;
    
    doc.save(nombreArchivo);
}

// Exportar Contactos a PDF
function exportarContactosPDF() {
    if (datosContactos.length === 0) {
        alert('No hay contactos para exportar');
        return;
    }
    
    // Obtener valor de búsqueda
    const buscar = document.getElementById('buscarContacto').value.toLowerCase().trim();
    
    // Filtrar contactos si hay búsqueda
    let contactosAExportar = datosContactos;
    
    if (buscar) {
        contactosAExportar = datosContactos.filter(c => {
            const estudiante = (c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '').toLowerCase();
            const nombrePadre = (c['Nombre Padre'] || c.nombrePadre || '').toLowerCase();
            const nombreMadre = (c['Nombre Madre'] || c.nombreMadre || '').toLowerCase();
            
            return estudiante.includes(buscar) || nombrePadre.includes(buscar) || nombreMadre.includes(buscar);
        });
    }
    
    if (contactosAExportar.length === 0) {
        alert('No hay contactos que coincidan con la búsqueda');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape'); // Horizontal para más espacio
    
    // Título personalizado
    let titulo = 'Reporte de Contactos de Padres';
    if (buscar) {
        titulo += ` - ${buscar.charAt(0).toUpperCase() + buscar.slice(1)}`;
    }
    const startY = agregarEncabezadoCENSA(doc, titulo);
    
    const tableData = contactosAExportar.map(c => [
        c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '-',
        c['Nombre Padre'] || c.nombrePadre || '-',
        c['Contacto Padre'] || c.telPadre || '-',
        c['Nombre Madre'] || c.nombreMadre || '-',
        c['Contacto Madre'] || c.telMadre || '-',
        c['Contacto Emergencia'] || c.telEmergencia || '-'
    ]);
    
    doc.autoTable({
        startY: startY,
        head: [['Estudiante', 'Padre', 'Tel. Padre', 'Madre', 'Tel. Madre', 'Emergencia']],
        body: tableData,
        theme: 'grid',
        headStyles: { 
            fillColor: [30, 58, 138], 
            fontSize: 9,
            fontStyle: 'bold'
        },
        styles: { 
            fontSize: 8,
            cellPadding: 3
        },
        columnStyles: {
            0: { cellWidth: 50 },  // Estudiante
            1: { cellWidth: 45 },  // Padre
            2: { cellWidth: 32 },  // Tel. Padre
            3: { cellWidth: 45 },  // Madre
            4: { cellWidth: 32 },  // Tel. Madre
            5: { cellWidth: 32 }   // Emergencia
        }
    });
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total de contactos: ${contactosAExportar.length}`, 14, finalY);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 5);
    
    // Nombre de archivo
    let nombreArchivo = 'Contactos_CENSA';
    if (buscar) {
        nombreArchivo += `_${buscar.replace(/ /g, '_')}`;
    }
    nombreArchivo += `_${new Date().toISOString().split('T')[0]}.pdf`;
    
    doc.save(nombreArchivo);
}

// Exportar Estudiantes a PDF
function exportarEstudiantesPDF() {
    // Obtener filtro de curso actual
    const cursoFiltro = document.getElementById('filtrarCursoEst')?.value || '';
    
    // Filtrar estudiantes según búsqueda actual
    let estudiantesAExportar = datosEstudiantes;
    
    if (cursoFiltro) {
        estudiantesAExportar = datosEstudiantes.filter(e => {
            const curso = e['Curso'] || e.curso || '';
            return curso === cursoFiltro;
        });
    }
    
    if (estudiantesAExportar.length === 0) {
        alert('No hay estudiantes para exportar con los filtros aplicados');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const titulo = cursoFiltro ? `Listado de Estudiantes - ${cursoFiltro}` : 'Listado de Estudiantes';
    const startY = agregarEncabezadoCENSA(doc, titulo);
    
    const tableData = estudiantesAExportar.map(e => [
        e['Nombre Completo'] || '-',
        e['Curso'] || '-'
    ]);
    
    doc.autoTable({
        startY: startY,
        head: [['Nombre Completo', 'Curso']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [44, 90, 160] },
        styles: { fontSize: 10 }
    });
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total de estudiantes: ${estudiantesAExportar.length}${cursoFiltro ? ' (filtrados)' : ''}`, 14, finalY);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 5);
    
    doc.save(`Estudiantes_CENSA_${new Date().toISOString().split('T')[0]}.pdf`);
}

// Exportar Reporte por Curso a PDF
function exportarReporteCursoPDF() {
    const curso = document.getElementById('cursoReporte').value;
    if (!curso) {
        alert('Seleccione un curso');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const startY = agregarEncabezadoCENSA(doc, `Reporte del Curso: ${curso}`);
    
    const incCurso = datosIncidencias.filter(i => (i['Curso'] || i.curso) === curso);
    const tardCurso = datosTardanzas.filter(t => (t['Curso'] || t.curso) === curso);
    const estCurso = datosEstudiantes.filter(e => (e['Curso'] || e.curso) === curso);
    
    // Resumen
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Resumen:', 14, startY);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`• Estudiantes: ${estCurso.length}`, 20, startY + 8);
    doc.text(`• Incidencias: ${incCurso.length}`, 20, startY + 14);
    doc.text(`• Tardanzas: ${tardCurso.length}`, 20, startY + 20);
    
    // Desglose de incidencias
    const leves = incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Leve').length;
    const graves = incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Grave').length;
    const muyGraves = incCurso.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Muy Grave').length;
    
    doc.text(`• Faltas Leves: ${leves}`, 20, startY + 26);
    doc.text(`• Faltas Graves: ${graves}`, 20, startY + 32);
    doc.text(`• Faltas Muy Graves: ${muyGraves}`, 20, startY + 38);
    
    doc.setFontSize(8);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, 280);
    
    doc.save(`Reporte_Curso_${curso}_${new Date().toISOString().split('T')[0]}.pdf`);
}

// Exportar Reporte Individual a PDF
function exportarReporteIndividualPDF() {
    const estudiante = document.getElementById('estudianteReporte').value;
    if (!estudiante) {
        alert('Escriba el nombre de un estudiante');
        return;
    }
    
    const infoEstudiante = datosEstudiantes.find(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        return nombre.toLowerCase() === estudiante.toLowerCase();
    });
    
    if (!infoEstudiante) {
        alert('Estudiante no encontrado');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const startY = agregarEncabezadoCENSA(doc, `Reporte Individual: ${estudiante}`);
    
    const curso = infoEstudiante['Curso'] || infoEstudiante.curso || '';
    const incEstudiante = datosIncidencias.filter(i => {
        const nombre = i['Nombre Estudiante'] || i.estudiante || '';
        return nombre.toLowerCase() === estudiante.toLowerCase();
    });
    const tardEstudiante = datosTardanzas.filter(t => {
        const nombre = t['Nombre Estudiante'] || t.estudiante || '';
        return nombre.toLowerCase() === estudiante.toLowerCase();
    });
    const contactoEstudiante = datosContactos.find(c => {
        const nombre = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
        return normalizarNombreCmp(nombre) === normalizarNombreCmp(estudiante);
    });
    
    let yPos = startY + 5;
    
    // Curso
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Curso: ${curso}`, 14, yPos);
    yPos += 10;
    
    // Estadísticas en formato de tarjetas
    const leves = incEstudiante.filter(i => (i['Tipo de falta'] || i.tipoFalta) === 'Leve').length;
    const graves = incEstudiante.filter(i => {
        const tipo = i['Tipo de falta'] || i.tipoFalta || '';
        return tipo === 'Grave' || tipo === 'Muy Grave';
    }).length;
    
    // Fondo de color para las estadísticas
    doc.setFillColor(220, 53, 69); // Rojo para incidencias
    doc.rect(14, yPos, 40, 20, 'F');
    doc.setFillColor(40, 167, 69); // Verde para tardanzas
    doc.rect(58, yPos, 40, 20, 'F');
    doc.setFillColor(0, 123, 255); // Azul para leves
    doc.rect(102, yPos, 40, 20, 'F');
    doc.setFillColor(108, 117, 125); // Gris para graves
    doc.rect(146, yPos, 40, 20, 'F');
    
    // Texto de las tarjetas
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Incidencias', 34, yPos + 6, { align: 'center' });
    doc.text('Tardanzas', 78, yPos + 6, { align: 'center' });
    doc.text('Faltas Leves', 122, yPos + 6, { align: 'center' });
    doc.text('Faltas Graves', 166, yPos + 6, { align: 'center' });
    
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(String(incEstudiante.length), 34, yPos + 15, { align: 'center' });
    doc.text(String(tardEstudiante.length), 78, yPos + 15, { align: 'center' });
    doc.text(String(leves), 122, yPos + 15, { align: 'center' });
    doc.text(String(graves), 166, yPos + 15, { align: 'center' });
    
    // Restablecer color de texto
    doc.setTextColor(0, 0, 0);
    yPos += 28;
    
    // Incidencias Registradas
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Incidencias Registradas:', 14, yPos);
    yPos += 5;
    
    if (incEstudiante.length > 0) {
        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        
        incEstudiante.forEach(inc => {
            const fechaInc = inc['Fecha y Hora'] || inc.fecha || '';
            const tipoFalta = inc['Tipo de falta'] || inc.tipoFalta || '';
            const descripcion = inc['Descripción'] || inc.descripcion || '';
            const fecha = fechaInc ? new Date(fechaInc).toLocaleDateString('es-DO') : '';
            
            // Verificar si hay espacio
            if (yPos > 270) {
                doc.addPage();
                yPos = 20;
            }
            
            doc.setFont('helvetica', 'bold');
            doc.text(`• ${fecha}`, 14, yPos);
            doc.setFont('helvetica', 'normal');
            doc.text(`- ${tipoFalta}:`, 45, yPos);
            
            // Descripción con word wrap
            const descripcionLineas = doc.splitTextToSize(descripcion, 150);
            doc.text(descripcionLineas, 14, yPos + 4);
            yPos += 4 + (descripcionLineas.length * 4) + 3;
        });
    } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(40, 167, 69);
        doc.text('✓ Sin incidencias registradas', 14, yPos);
        doc.setTextColor(0, 0, 0);
        yPos += 5;
    }
    
    yPos += 5;
    
    // Tardanzas
    if (yPos > 250) {
        doc.addPage();
        yPos = 20;
    }
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Tardanzas:', 14, yPos);
    yPos += 5;
    
    if (tardEstudiante.length > 0) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(40, 167, 69);
        doc.text(`Total de tardanzas: ${tardEstudiante.length}`, 14, yPos);
        doc.setTextColor(0, 0, 0);
    } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(40, 167, 69);
        doc.text('✓ Sin tardanzas registradas', 14, yPos);
        doc.setTextColor(0, 0, 0);
    }
    
    yPos += 8;
    
    // Información de Contacto
    if (yPos > 240) {
        doc.addPage();
        yPos = 20;
    }
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Información de Contacto:', 14, yPos);
    yPos += 5;
    
    if (contactoEstudiante) {
        const nombrePadre = contactoEstudiante['Nombre Padre'] || contactoEstudiante.nombrePadre || 'No registrado';
        const telPadre = contactoEstudiante['Contacto Padre'] || contactoEstudiante.telPadre || 'Sin teléfono';
        const nombreMadre = contactoEstudiante['Nombre Madre'] || contactoEstudiante.nombreMadre || 'No registrado';
        const telMadre = contactoEstudiante['Contacto Madre'] || contactoEstudiante.telMadre || 'Sin teléfono';
        const telEmergencia = contactoEstudiante['Contacto Emergencia'] || contactoEstudiante.telEmergencia || 'No registrado';
        
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(`• Padre: ${nombrePadre} - ${telPadre}`, 14, yPos);
        yPos += 5;
        doc.text(`• Madre: ${nombreMadre} - ${telMadre}`, 14, yPos);
        yPos += 5;
        doc.text(`• Contacto de Emergencia: ${telEmergencia}`, 14, yPos);
    } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(255, 193, 7);
        doc.text('⚠ Sin contactos registrados', 14, yPos);
        doc.setTextColor(0, 0, 0);
    }
    
    // Reuniones y Acuerdos con Padres
    yPos += 10;
    if (yPos > 230) {
        doc.addPage();
        yPos = 20;
    }
    
    const reunionesEstudiante = datosReuniones
        .filter(r => {
            const nombre = r['Nombre Estudiante'] || r.estudiante || '';
            return nombre.toLowerCase() === estudiante.toLowerCase();
        })
        .sort((a, b) => {
            const fechaA = new Date(a['Fecha y Hora'] || a.fecha || '');
            const fechaB = new Date(b['Fecha y Hora'] || b.fecha || '');
            return fechaB - fechaA; // Más recientes primero
        })
        .slice(0, 5); // Últimas 5 reuniones
    
    doc.setFillColor(76, 175, 80); // Verde para reuniones
    doc.rect(14, yPos, 40, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Reuniones', 34, yPos + 6, { align: 'center' });
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(reunionesEstudiante.length.toString(), 34, yPos + 15, { align: 'center' });
    doc.setTextColor(0, 0, 0);
    yPos += 25;
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Reuniones con Padre/Madre/Tutor', 14, yPos);
    yPos += 6;
    
    if (reunionesEstudiante.length > 0) {
        reunionesEstudiante.forEach((reunion, index) => {
            if (yPos > 245) {
                doc.addPage();
                yPos = 20;
            }
            
            const fecha = reunion['Fecha y Hora'] || reunion.fecha || '';
            const padrePresente = reunion['Padre/Madre Presente'] || reunion.padrePresente || '';
            const nombrePadre = reunion['Nombre Padre/Madre'] || reunion.nombrePadre || '';
            const motivo = reunion['Motivo'] || reunion.motivo || '';
            const acuerdos = reunion['Acuerdos Establecidos'] || reunion.acuerdos || '';
            const estado = reunion['Estado'] || reunion.estado || '';
            
            // Número de reunión
            const numeroReunion = reunionesEstudiante.length - index;
            
            // Título de la reunión
            doc.setFontSize(10);
            doc.setFont('helvetica', 'bold');
            doc.text(`Reunión No. ${numeroReunion} el ${fecha ? new Date(fecha).toLocaleDateString('es-DO') : 'Sin fecha'}`, 14, yPos);
            yPos += 5;
            
            // Información básica
            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            doc.text('Presente:', 14, yPos);
            doc.setFont('helvetica', 'normal');
            doc.text(nombrePadre || padrePresente, 35, yPos);
            yPos += 4;
            
            doc.setFont('helvetica', 'bold');
            doc.text('Motivo:', 14, yPos);
            doc.setFont('helvetica', 'normal');
            doc.text(motivo, 30, yPos);
            yPos += 4;
            
            // Acuerdos
            if (acuerdos) {
                doc.setFont('helvetica', 'bold');
                doc.text('Acuerdos:', 14, yPos);
                yPos += 4;
                
                // Separar acuerdos por líneas o por números
                const acuerdosArray = acuerdos.split(/\n|(?=\d+[\.\)])/g).filter(a => a.trim());
                
                acuerdosArray.forEach((acuerdo, i) => {
                    if (yPos > 275) {
                        doc.addPage();
                        yPos = 20;
                    }
                    
                    // Limpiar el acuerdo y numerarlo
                    let textoAcuerdo = acuerdo.trim().replace(/^\d+[\.\)]\s*/, '');
                    
                    doc.setFont('helvetica', 'normal');
                    const acuerdoFormateado = doc.splitTextToSize(`${i + 1}.${textoAcuerdo}`, 175);
                    
                    acuerdoFormateado.forEach(linea => {
                        if (yPos > 275) {
                            doc.addPage();
                            yPos = 20;
                        }
                        doc.text(linea, 14, yPos);
                        yPos += 4;
                    });
                });
            }
            
            // Estado con color
            doc.setFont('helvetica', 'bold');
            doc.text('Estado:', 14, yPos);
            
            if (estado === 'Cumplido') {
                doc.setTextColor(21, 87, 36); // Verde
            } else if (estado === 'En seguimiento') {
                doc.setTextColor(12, 84, 96); // Azul
            } else {
                doc.setTextColor(114, 28, 36); // Rojo
            }
            doc.text(estado, 30, yPos);
            doc.setTextColor(0, 0, 0);
            yPos += 6;
            
            // Línea separadora entre reuniones
            doc.setDrawColor(0, 0, 0); // Color negro
            doc.setLineWidth(0.5); // Grosor de línea
            doc.line(14, yPos, 196, yPos); // Línea horizontal de margen a margen
            yPos += 6;
        });
    } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(76, 175, 80);
        doc.text('✓ Sin reuniones registradas', 14, yPos);
        doc.setTextColor(0, 0, 0);
    }
    
    // Pie de página
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, 285);
    
    doc.save(`Reporte_${estudiante.replace(/ /g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
}

// ==================
// FUNCIONES MÓDULO REUNIONES
// ==================

// Autocompletado para Reuniones
function filtrarEstudiantesReunion() {
    const input = document.getElementById('estudianteReunion');
    const sugerencias = document.getElementById('sugerenciasReunion');
    const texto = input.value.toLowerCase().trim();
    
    if (texto.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    const coincidencias = datosEstudiantes.filter(e => {
        const nombre = (e['Nombre Completo'] || e.nombre || '').toLowerCase();
        return nombre.includes(texto);
    }).slice(0, 20);
    
    if (coincidencias.length === 0) {
        sugerencias.style.display = 'none';
        return;
    }
    
    sugerencias.innerHTML = coincidencias.map(e => {
        const nombre = e['Nombre Completo'] || e.nombre || '';
        const curso = e['Curso'] || e.curso || '';
        const nombreEscapado = nombre.replace(/'/g, "\\'");
        const cursoEscapado = curso.replace(/'/g, "\\'");
        return `<div onclick="seleccionarEstudianteReunion('${nombreEscapado}', '${cursoEscapado}')" 
                     style="padding:10px;cursor:pointer;border-bottom:1px solid #eee;"
                     class="sugerencia-item" 
                     >
                    <strong>${nombre}</strong><br>
                    <small style="color:#666;">${curso}</small>
                </div>`;
    }).join('');
    
    sugerencias.style.display = 'block';
}

function mostrarSugerenciasReunion() {
    const input = document.getElementById('estudianteReunion');
    if (input.value.trim().length > 0) {
        filtrarEstudiantesReunion();
    }
}

function seleccionarEstudianteReunion(nombre, curso) {
    const input = document.getElementById('estudianteReunion');
    const cursoSelect = document.getElementById('cursoReunion');
    const sugerencias = document.getElementById('sugerenciasReunion');
    
    input.value = nombre;
    cursoSelect.value = curso;
    
    cursoSelect.style.background = '';
    setTimeout(() => {
        cursoSelect.style.background = '';
    }, 1000);
    
    sugerencias.style.display = 'none';
    
    // Auto-llenar nombre del padre si existe en contactos
    autocompletarNombrePadre(nombre);
}

function onSelectPadreReunion(value) {
    const campoNombre = document.getElementById('nombrePadreReunion');
    if (!campoNombre) return;
    if (value === '__manual__') {
        campoNombre.style.display = 'block';
        campoNombre.value = '';
        campoNombre.focus();
    } else if (value) {
        campoNombre.value = value;
        campoNombre.style.display = 'none';
    } else {
        campoNombre.value = '';
        campoNombre.style.display = 'none';
    }
}

function autocompletarNombrePadre(nombreEstudiante) {
    const contacto = datosContactos.find(c => {
        const nombre = c['Nombre Estudiante'] || c['Mombre Estudiante'] || c.estudiante || '';
        return normalizarNombreCmp(nombre) === normalizarNombreCmp(nombreEstudiante);
    });

    const campoNombre = document.getElementById('nombrePadreReunion');
    const selectPadre = document.getElementById('selectPadreReunion');

    if (!campoNombre || !selectPadre) return;

    // Resetear
    campoNombre.value = '';
    campoNombre.style.display = 'block';
    selectPadre.innerHTML = '<option value="">-- Seleccione el padre/madre --</option>';

    if (contacto) {
        const nombrePadre = contacto['Nombre Padre'] || contacto.nombrePadre || '';
        const nombreMadre = contacto['Nombre Madre'] || contacto.nombreMadre || '';
        const nombreTutor = contacto['Nombre Tutor'] || contacto.nombreTutor || '';

        const opciones = [];
        if (nombrePadre && nombrePadre !== '-') opciones.push({ label: '\u{1F468} Padre: ' + nombrePadre, value: nombrePadre });
        if (nombreMadre && nombreMadre !== '-') opciones.push({ label: '\u{1F469} Madre: ' + nombreMadre, value: nombreMadre });
        if (nombreTutor && nombreTutor !== '-') opciones.push({ label: '\u{1F9D1} Tutor/a: ' + nombreTutor, value: nombreTutor });

        if (opciones.length > 1) {
            opciones.forEach(op => {
                const opt = document.createElement('option');
                opt.value = op.value;
                opt.textContent = op.label;
                selectPadre.appendChild(opt);
            });
            // Add manual entry option
            const optManual = document.createElement('option');
            optManual.value = '__manual__';
            optManual.textContent = '\u270F\uFE0F Escribir manualmente...';
            selectPadre.appendChild(optManual);

            selectPadre.style.display = 'block';
            campoNombre.style.display = 'none'; // hide input, select is enough
        } else if (opciones.length === 1) {
            selectPadre.style.display = 'none';
            campoNombre.style.display = 'block';
            campoNombre.value = opciones[0].value;
        } else {
            selectPadre.style.display = 'none';
            campoNombre.style.display = 'block';
            campoNombre.placeholder = 'Sin contactos registrados';
        }
    } else {
        selectPadre.style.display = 'none';
        campoNombre.style.display = 'block';
        campoNombre.placeholder = 'Nombre completo';
    }
}

function registrarReunion(e) {
    e.preventDefault();
    
    // Verificar si estamos en modo edición
    const modoEdicion = document.getElementById('formReunion').dataset.modoEdicion;
    const indiceEdicion = document.getElementById('formReunion').dataset.indiceEdicion;

    // Si el motivo es "Otro", usar el texto escrito en el campo libre
    let _motivoReunion = document.getElementById('motivoReunion').value;
    if (_motivoReunion === 'Otro') {
        const _motOtroEl = document.getElementById('motivoReunionOtro');
        const _motOtro = _motOtroEl ? _motOtroEl.value.trim() : '';
        if (!_motOtro) { alert('⚠️ Escriba el motivo de la reunión (seleccionó "Otro").'); return; }
        _motivoReunion = _motOtro;
    }

    const reunion = {
        'Fecha y Hora': document.getElementById('fechaReunion').value,
        'Tipo': document.getElementById('tipoReunion').value,
        'Nombre Estudiante': document.getElementById('estudianteReunion').value,
        'Curso': document.getElementById('cursoReunion').value,
        'Padre/Madre Presente': document.getElementById('padrePresente').value,
        'Nombre Padre/Madre': document.getElementById('nombrePadreReunion').value,
        'Personal UGC': document.getElementById('docenteReunion').value,
        'Motivo': _motivoReunion,
        'Situación Tratada': document.getElementById('situacionTratada').value,
        'Acuerdos Establecidos': document.getElementById('acuerdosEstablecidos').value,
        'Fecha Seguimiento': document.getElementById('fechaSeguimiento').value,
        'Estado': document.getElementById('estadoAcuerdo').value,
        'Observaciones': document.getElementById('observacionesReunion').value,
        'Año Escolar': ANIO_ACTIVO
    };
    
    // Solo es una EDICIÓN real si seguimos en modo edición Y el estudiante del
    // formulario coincide con el de la fila que se abrió. Si cambió, el usuario
    // está registrando otra reunión: se AGREGA al final (no sobrescribe).
    const _reunEdit = (modoEdicion === 'true') ? datosReuniones[parseInt(indiceEdicion)] : null;
    const _esEdicionRealReun = !!_reunEdit && normalizarNombreCmp(_reunEdit['Nombre Estudiante'] || _reunEdit.estudiante || '') === normalizarNombreCmp(reunion['Nombre Estudiante'] || '');

    if (_esEdicionRealReun) {
        // Actualizar reunión existente - preservar el campo Asistió si existe
        const reunionExistente = _reunEdit;
        reunion['Asistió'] = reunionExistente['Asistió'] || reunionExistente['asistio'] || reunionExistente.asistio || 'No';
        // Conservar la fila real de la hoja para actualizar el registro correcto
        if (reunionExistente && reunionExistente._fila != null) reunion._fila = reunionExistente._fila;

        datosReuniones[parseInt(indiceEdicion)] = reunion;
        if (CONFIG.urlReuniones) enviarGoogleSheets(CONFIG.urlReuniones, reunion, 'actualizar', parseInt(indiceEdicion));
        mostrarAlerta('alertReuniones', '✅ Reunión actualizada correctamente');

        // Salir del modo edición
        document.getElementById('formReunion').dataset.modoEdicion = 'false';
        document.getElementById('formReunion').dataset.indiceEdicion = '';

        // Cambiar texto del botón de vuelta
        const btnSubmit = document.querySelector('#formReunion button[type="submit"]');
        if (btnSubmit) btnSubmit.textContent = 'Registrar Reunión';

        // Ocultar botón cancelar
        const btnCancelar = document.getElementById('btnCancelarEdicionReunion');
        if (btnCancelar) btnCancelar.style.display = 'none';
    } else {
        // Registrar nueva reunión - asegurar salir de cualquier modo edición activo
        document.getElementById('formReunion').dataset.modoEdicion = 'false';
        document.getElementById('formReunion').dataset.indiceEdicion = '';
        const _btnSubR = document.querySelector('#formReunion button[type="submit"]');
        if (_btnSubR) _btnSubR.textContent = 'Registrar Reunión';
        const _btnCanR = document.getElementById('btnCancelarEdicionReunion');
        if (_btnCanR) _btnCanR.style.display = 'none';
        delete reunion._fila; // un registro nuevo nunca lleva fila
        reunion['Asistió'] = 'No';

        datosReuniones.push(reunion);
        if (CONFIG.urlReuniones) enviarGoogleSheets(CONFIG.urlReuniones, reunion);
        mostrarAlerta('alertReuniones', '✅ Reunión registrada correctamente');
        document.getElementById('fechaReunion').value = new Date().toISOString().slice(0,16);
    }
    
    document.getElementById('formReunion').reset();
    onCambioMotivoReunion(); // Ocultar campo "Otro" y panel de tardanzas tras limpiar
    const selPadre = document.getElementById('selectPadreReunion');
    if (selPadre) { selPadre.style.display = 'none'; selPadre.innerHTML = '<option value="">-- Seleccione el padre/madre --</option>'; }
    cargarTablaReuniones();
    actualizarEstadisticasReuniones();
    buscarReuniones(); // Actualizar tabla de búsqueda también
}

function editarReunion(indice) {
    const reunion = datosReuniones[indice];
    if (!reunion) return;
    
    // Scroll al formulario
    document.querySelector('#formReunion').scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    // CONVERTIR FECHA Y HORA AL FORMATO datetime-local (YYYY-MM-DDTHH:mm)
    let fechaReunionFormateada = '';
    if (reunion['Fecha y Hora']) {
        try {
            const fecha = new Date(reunion['Fecha y Hora']);
            if (!isNaN(fecha.getTime())) {
                const año = fecha.getFullYear();
                const mes = String(fecha.getMonth() + 1).padStart(2, '0');
                const dia = String(fecha.getDate()).padStart(2, '0');
                const horas = String(fecha.getHours()).padStart(2, '0');
                const minutos = String(fecha.getMinutes()).padStart(2, '0');
                fechaReunionFormateada = `${año}-${mes}-${dia}T${horas}:${minutos}`;
            }
        } catch (error) {
            console.error('Error al formatear fecha reunión:', error);
        }
    }
    
    // CONVERTIR FECHA DE SEGUIMIENTO AL FORMATO date (YYYY-MM-DD)
    let fechaSeguimientoFormateada = '';
    if (reunion['Fecha Seguimiento']) {
        try {
            const fecha = new Date(reunion['Fecha Seguimiento']);
            if (!isNaN(fecha.getTime())) {
                const año = fecha.getFullYear();
                const mes = String(fecha.getMonth() + 1).padStart(2, '0');
                const dia = String(fecha.getDate()).padStart(2, '0');
                fechaSeguimientoFormateada = `${año}-${mes}-${dia}`;
            }
        } catch (error) {
            console.error('Error al formatear fecha seguimiento:', error);
        }
    }
    
    // Llenar el formulario con los datos
    document.getElementById('fechaReunion').value = fechaReunionFormateada;
    document.getElementById('tipoReunion').value = reunion['Tipo'] || 'Presencial';
    document.getElementById('estudianteReunion').value = reunion['Nombre Estudiante'] || '';
    document.getElementById('cursoReunion').value = reunion['Curso'] || '';
    document.getElementById('padrePresente').value = reunion['Padre/Madre Presente'] || '';
    // Al editar: mostrar input, ocultar select
    const _selPadreEdit = document.getElementById('selectPadreReunion');
    const _inputPadreEdit = document.getElementById('nombrePadreReunion');
    if (_selPadreEdit) _selPadreEdit.style.display = 'none';
    if (_inputPadreEdit) { _inputPadreEdit.style.display = 'block'; _inputPadreEdit.value = reunion['Nombre Padre/Madre'] || ''; }
    document.getElementById('docenteReunion').value = reunion['Personal UGC'] || '';
    (function() {
        const _selMR = document.getElementById('motivoReunion');
        const _otroMR = document.getElementById('motivoReunionOtro');
        const _valMR = reunion['Motivo'] || '';
        const _opcionesMR = Array.from(_selMR.options).map(o => o.value);
        if (_valMR && _opcionesMR.indexOf(_valMR) === -1) {
            // Motivo personalizado: seleccionar "Otro" y mostrar el texto
            _selMR.value = 'Otro';
            if (_otroMR) { _otroMR.style.display = 'block'; _otroMR.value = _valMR; }
        } else {
            _selMR.value = _valMR;
            if (_otroMR) { _otroMR.style.display = 'none'; _otroMR.value = ''; }
        }
    })();
    // Mostrar el panel y los botones según el motivo cargado
    onCambioMotivoReunion();
    document.getElementById('situacionTratada').value = reunion['Situación Tratada'] || '';
    document.getElementById('acuerdosEstablecidos').value = reunion['Acuerdos Establecidos'] || '';
    document.getElementById('fechaSeguimiento').value = fechaSeguimientoFormateada;
    document.getElementById('estadoAcuerdo').value = reunion['Estado'] || '';
    document.getElementById('observacionesReunion').value = reunion['Observaciones'] || '';
    
    // Marcar el formulario como en modo edición
    document.getElementById('formReunion').dataset.modoEdicion = 'true';
    document.getElementById('formReunion').dataset.indiceEdicion = indice;
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formReunion button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = '✅ Actualizar Reunión';
    
    // Mostrar botón cancelar si no existe
    let btnCancelar = document.getElementById('btnCancelarEdicionReunion');
    if (!btnCancelar) {
        btnCancelar = document.createElement('button');
        btnCancelar.id = 'btnCancelarEdicionReunion';
        btnCancelar.type = 'button';
        btnCancelar.className = 'btn btn-secondary';
        btnCancelar.textContent = '🔄 Cancelar';
        btnCancelar.style.marginLeft = '10px';
        btnCancelar.onclick = cancelarEdicionReunion;
        btnSubmit.parentNode.appendChild(btnCancelar);
    } else {
        btnCancelar.style.display = 'inline-block';
    }
    
    // Resaltar el formulario
    const form = document.getElementById('formReunion');
    form.style.background = '';
    setTimeout(() => {
        form.style.background = '';
    }, 2000);
    
    // Mostrar mensaje informativo
    mostrarAlerta('alertReuniones', '✏️ Editando reunión. Realiza los cambios y guarda.', 'info');
}

function cancelarEdicionReunion() {
    // Limpiar formulario
    document.getElementById('formReunion').reset();
    onCambioMotivoReunion(); // Ocultar campo "Otro" y panel de tardanzas tras limpiar
    const selPadre2 = document.getElementById('selectPadreReunion');
    if (selPadre2) { selPadre2.style.display = 'none'; selPadre2.innerHTML = '<option value="">-- Seleccione el padre/madre --</option>'; }
    document.getElementById('fechaReunion').value = new Date().toISOString().slice(0,16);
    
    // Salir del modo edición
    document.getElementById('formReunion').dataset.modoEdicion = 'false';
    document.getElementById('formReunion').dataset.indiceEdicion = '';
    
    // Cambiar texto del botón
    const btnSubmit = document.querySelector('#formReunion button[type="submit"]');
    if (btnSubmit) btnSubmit.textContent = 'Registrar Reunión';
    
    // Ocultar botón cancelar
    const btnCancelar = document.getElementById('btnCancelarEdicionReunion');
    if (btnCancelar) btnCancelar.style.display = 'none';
    
    // Ocultar alerta
    document.getElementById('alertReuniones').style.display = 'none';
}


// Lee el valor de asistencia de una reunión de forma tolerante:
// acepta distintas claves de columna y normaliza acentos/mayúsculas/booleanos.
// Devuelve true si la persona asistió, false en caso contrario.
function leerAsistio(r) {
    if (!r) return false;
    let v = r['Asistió'];
    if (v === undefined) v = r['¿Asistió?'];
    if (v === undefined) v = r['Asistio'];
    if (v === undefined) v = r['asistio'];
    if (v === undefined) v = r.asistio;
    if (v === true) return true;
    if (v === false || v === null || v === undefined) return false;
    v = String(v).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return v === 'si' || v === 's' || v === 'yes' || v === 'y' ||
           v === 'true' || v === 'verdadero' || v === 'x' || v === '1';
}

function cargarTablaReuniones() {
    const tbody = document.getElementById('bodyReuniones');
    if (datosReuniones.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:40px;color:#999;">No hay reuniones registradas</td></tr>';
        return;
    }
    
    tbody.innerHTML = datosReuniones.map((r, index) => {
        if (!esAnioActivo(r)) return '';  // mostrar solo el año activo, conservando el índice real
        const _est = (r['Nombre Estudiante'] || r.estudiante || '').toString().trim();
        const _fec = (r['Fecha y Hora'] || r.fecha || '').toString().trim();
        if (!_est && !_fec) return '';  // saltar filas vacías
        const fecha = r['Fecha y Hora'] || r.fecha || '';
        const tipo = r['Tipo'] || r.tipo || 'Presencial';
        const estudiante = r['Nombre Estudiante'] || r.estudiante || '';
        const curso = r['Curso'] || r.curso || '';
        const padrePresente = r['Padre/Madre Presente'] || r.padrePresente || '';
        const nombrePadre = r['Nombre Padre/Madre'] || r.nombrePadre || '';
        const motivo = r['Motivo'] || r.motivo || '';
        const estado = r['Estado'] || r.estado || '';
        const fechaSeguimiento = r['Fecha Seguimiento'] || r.fechaSeguimiento || '';
        const asistio = r['Asistió'] || r['asistio'] || r.asistio || 'No';
        
        // Icono según tipo
        const iconoTipo = tipo === 'Llamada telefónica' ? '📞' : '🏫';
        
        // Calcular número de reunión en orden cronológico
        const reunionesEstudiante = datosReuniones
            .filter(reunion => {
                const est = reunion['Nombre Estudiante'] || reunion.estudiante || '';
                return est.toLowerCase() === estudiante.toLowerCase();
            })
            .sort((a, b) => {
                const fechaA = new Date(a['Fecha y Hora'] || a.fecha || '');
                const fechaB = new Date(b['Fecha y Hora'] || b.fecha || '');
                return fechaA - fechaB;
            });
        
        const numeroReunion = reunionesEstudiante.findIndex(reunion => reunion === r) + 1;
        
        // Colores según número de reunión
        const badgeReuniones = numeroReunion >= 5 ? 'badge-warning' : 
                              numeroReunion >= 3 ? 'badge-info' : 'badge-success';
        
        // Colores según estado
        let badgeEstado = 'badge-info';
        let colorEstado = '#0c5460';
        if (estado === 'Cumplido') {
            badgeEstado = 'badge-success';
            colorEstado = '#155724';
        } else if (estado === 'No cumplido') {
            badgeEstado = 'badge-muy-grave';
            colorEstado = '#721c24';
        } else if (estado === 'Parcialmente cumplido') {
            badgeEstado = 'badge-warning';
            colorEstado = '#856404';
        }
        
        // Checkbox de asistencia (lectura tolerante del valor guardado)
        const asistioSi = leerAsistio(r);
        const checked = asistioSi ? 'checked' : '';
        const colorCheck = asistioSi ? '#10b981' : '#9ca3af';
        const textoCheck = asistioSi ? 'Sí' : 'No';
        
        return `
        <tr onclick="editarReunion(${index})" style="cursor:pointer;" title="Click para editar">
            <td>${fecha ? new Date(fecha).toLocaleDateString('es-DO', {day:'2-digit',month:'2-digit',year:'numeric'}) : ''}<br><small>${fecha ? new Date(fecha).toLocaleTimeString('es-DO', {hour:'2-digit',minute:'2-digit'}) : ''}</small></td>
            <td style="text-align:center;">${iconoTipo}<br><small>${tipo}</small></td>
            <td><strong>${estudiante}</strong><br><small>${curso}</small></td>
            <td>${nombrePadre || padrePresente}<br><small>${padrePresente}</small></td>
            <td style="text-align:center;" onclick="event.stopPropagation();">
                <label style="display:flex;align-items:center;justify-content:center;cursor:pointer;gap:5px;">
                    <input type="checkbox" ${checked} onchange="toggleAsistencia(${index}, this.checked)" style="width:18px;height:18px;cursor:pointer;">
                    <span style="color:${colorCheck};font-weight:600;font-size:0.9em;">${textoCheck}</span>
                </label>
            </td>
            <td style="text-align:center;"><span class="status-badge ${badgeReuniones}">${numeroReunion}ª vez</span></td>
            <td>${motivo}</td>
            <td><span class="status-badge ${badgeEstado}" style="color:${colorEstado}">${estado}</span></td>
            <td>${fechaSeguimiento ? new Date(fechaSeguimiento).toLocaleDateString('es-DO') : '-'}</td>
            <td style="white-space:nowrap;">
                <div style="display:flex;flex-direction:column;gap:3px;align-items:center;">
                    <button class="btn btn-primary" onclick="event.stopPropagation(); verDetalleReunion(${index})" style="padding:3px 8px;font-size:0.75em;width:100%;">👁️ Ver</button>
                    <button class="btn btn-success" onclick="event.stopPropagation(); generarActaReunion(${index})" style="padding:3px 8px;font-size:0.75em;width:100%;">📄 Acta</button>
                </div>
            </td>
        </tr>
        `;
    }).join('');
    if (!tbody.innerHTML.trim()) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:40px;color:#999;">No hay reuniones registradas para el año activo</td></tr>';
    }
}

// Función para marcar/desmarcar asistencia a reunión
function toggleAsistencia(indice, asistio) {
    const reunion = datosReuniones[indice];
    if (!reunion) return;

    // Actualizar valor
    const nuevoValor = asistio ? 'Sí' : 'No';
    // La columna de asistencia en la hoja puede llamarse "Asistió", "¿Asistió?", etc.
    // Debemos escribir el nuevo valor en la MISMA clave que ya tiene el registro;
    // si no, al guardar la fila completa quedaría una clave vieja con el valor
    // anterior y el Apps Script tomaría esa (la asistencia "revertiría" a No).
    const esClaveAsistencia = (k) => String(k).trim().toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '') === 'asistio';
    let encontrada = false;
    Object.keys(reunion).forEach(k => {
        if (esClaveAsistencia(k)) { reunion[k] = nuevoValor; encontrada = true; }
    });
    if (!encontrada) reunion['Asistió'] = nuevoValor;
    datosReuniones[indice] = reunion;
    
    // Guardar en Google Sheets
    if (CONFIG.urlReuniones) {
        enviarGoogleSheets(CONFIG.urlReuniones, reunion, 'actualizar', indice);
    }
    
    // Recargar tabla para actualizar visualmente
    cargarTablaReuniones();
    
    // Mostrar notificación
    const mensaje = asistio ? '✅ Asistencia registrada' : '⚪ Asistencia desmarcada';
    mostrarAlerta('alertReuniones', mensaje, 'info');
}

function actualizarEstadisticasReuniones() {
    const reunionesAnio = datosReuniones.filter(esAnioActivo);
    const totalReuniones = reunionesAnio.length;
    const hoy = new Date();
    const mesActual = hoy.getMonth();
    const añoActual = hoy.getFullYear();

    const reunionesMes = reunionesAnio.filter(r => {
        const fecha = r['Fecha y Hora'] || r.fecha || '';
        if (!fecha) return false;
        const fechaReunion = new Date(fecha);
        return fechaReunion.getMonth() === mesActual && fechaReunion.getFullYear() === añoActual;
    }).length;

    const acuerdosActivos = reunionesAnio.filter(r => {
        const estado = r['Estado'] || r.estado || '';
        return estado === 'En seguimiento' || estado === 'Parcialmente cumplido';
    }).length;

    // Contar TODAS las reuniones con estado "En seguimiento" (sin importar fecha)
    const seguimientosPendientes = reunionesAnio.filter(r => {
        const estado = r['Estado'] || r.estado || '';
        return estado === 'En seguimiento';
    }).length;
    
    document.getElementById('totalReuniones').textContent = totalReuniones;
    document.getElementById('reunionesMes').textContent = reunionesMes;
    document.getElementById('acuerdosActivos').textContent = acuerdosActivos;
    document.getElementById('seguimientosPendientes').textContent = seguimientosPendientes;
}

function buscarReuniones() {
    const buscar = document.getElementById('buscarReunion').value.toLowerCase().trim();
    const curso = document.getElementById('filtrarCursoReunion').value;
    const estado = document.getElementById('filtrarEstadoReunion').value;
    
    const filtrados = datosReuniones.filter(r => {
        if (!esAnioActivo(r)) return false;  // solo año activo
        const estudiante = (r['Nombre Estudiante'] || r.estudiante || '').toLowerCase();
        const nombrePadre = (r['Nombre Padre/Madre'] || r.nombrePadre || '').toLowerCase();
        const cursoR = r['Curso'] || r.curso || '';
        const estadoR = r['Estado'] || r.estado || '';
        
        const coincideBusqueda = !buscar || estudiante.includes(buscar) || nombrePadre.includes(buscar);
        const coincideCurso = !curso || cursoR === curso;
        const coincideEstado = !estado || estadoR === estado;
        
        return coincideBusqueda && coincideCurso && coincideEstado;
    });
    
    const tbody = document.getElementById('bodyReuniones');
    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:40px;color:#999;">No se encontraron resultados</td></tr>';
        return;
    }
    
    // Renderizar filtrados pero con índices del array original
    tbody.innerHTML = filtrados.map((r) => {
        // Encontrar el índice REAL en el array original datosReuniones
        const indiceReal = datosReuniones.indexOf(r);
        
        const fecha = r['Fecha y Hora'] || r.fecha || '';
        const tipo = r['Tipo'] || r.tipo || 'Presencial';
        const estudiante = r['Nombre Estudiante'] || r.estudiante || '';
        const curso = r['Curso'] || r.curso || '';
        const padrePresente = r['Padre/Madre Presente'] || r.padrePresente || '';
        const nombrePadre = r['Nombre Padre/Madre'] || r.nombrePadre || '';
        const motivo = r['Motivo'] || r.motivo || '';
        const estado = r['Estado'] || r.estado || '';
        const fechaSeguimiento = r['Fecha Seguimiento'] || r.fechaSeguimiento || '';
        const asistio = r['Asistió'] || r['asistio'] || r.asistio || 'No';
        
        // Icono según tipo
        const iconoTipo = tipo === 'Llamada telefónica' ? '📞' : '🏫';
        
        // Calcular número de reunión en orden cronológico usando el array ORIGINAL
        const reunionesEstudiante = datosReuniones
            .filter(reunion => {
                const est = reunion['Nombre Estudiante'] || reunion.estudiante || '';
                return est.toLowerCase() === estudiante.toLowerCase();
            })
            .sort((a, b) => {
                const fechaA = new Date(a['Fecha y Hora'] || a.fecha || '');
                const fechaB = new Date(b['Fecha y Hora'] || b.fecha || '');
                return fechaA - fechaB;
            });
        
        const numeroReunion = reunionesEstudiante.findIndex(reunion => reunion === r) + 1;
        
        // Colores según número de reunión
        const badgeReuniones = numeroReunion >= 5 ? 'badge-warning' : 
                              numeroReunion >= 3 ? 'badge-info' : 'badge-success';
        
        // Colores según estado
        let badgeEstado = 'badge-info';
        let colorEstado = '#0c5460';
        if (estado === 'Cumplido') {
            badgeEstado = 'badge-success';
            colorEstado = '#155724';
        } else if (estado === 'No cumplido') {
            badgeEstado = 'badge-muy-grave';
            colorEstado = '#721c24';
        } else if (estado === 'Parcialmente cumplido') {
            badgeEstado = 'badge-warning';
            colorEstado = '#856404';
        }
        
        // Checkbox de asistencia (lectura tolerante del valor guardado)
        const asistioSi = leerAsistio(r);
        const checked = asistioSi ? 'checked' : '';
        const colorCheck = asistioSi ? '#10b981' : '#9ca3af';
        const textoCheck = asistioSi ? 'Sí' : 'No';
        
        return `
        <tr onclick="editarReunion(${indiceReal})" style="cursor:pointer;" title="Click para editar">
            <td>${fecha ? new Date(fecha).toLocaleDateString('es-DO', {day:'2-digit',month:'2-digit',year:'numeric'}) : ''}<br><small>${fecha ? new Date(fecha).toLocaleTimeString('es-DO', {hour:'2-digit',minute:'2-digit'}) : ''}</small></td>
            <td style="text-align:center;">${iconoTipo}<br><small>${tipo}</small></td>
            <td><strong>${estudiante}</strong><br><small>${curso}</small></td>
            <td>${nombrePadre || padrePresente}<br><small>${padrePresente}</small></td>
            <td style="text-align:center;" onclick="event.stopPropagation();">
                <label style="display:flex;align-items:center;justify-content:center;cursor:pointer;gap:5px;">
                    <input type="checkbox" ${checked} onchange="toggleAsistencia(${indiceReal}, this.checked)" style="width:18px;height:18px;cursor:pointer;">
                    <span style="color:${colorCheck};font-weight:600;font-size:0.9em;">${textoCheck}</span>
                </label>
            </td>
            <td style="text-align:center;"><span class="status-badge ${badgeReuniones}">${numeroReunion}ª vez</span></td>
            <td>${motivo}</td>
            <td><span class="status-badge ${badgeEstado}" style="color:${colorEstado}">${estado}</span></td>
            <td>${fechaSeguimiento ? new Date(fechaSeguimiento).toLocaleDateString('es-DO') : '-'}</td>
            <td style="white-space:nowrap;">
                <div style="display:flex;flex-direction:column;gap:3px;align-items:center;">
                    <button class="btn btn-primary" onclick="event.stopPropagation(); verDetalleReunion(${indiceReal})" style="padding:3px 8px;font-size:0.75em;width:100%;">👁️ Ver</button>
                    <button class="btn btn-success" onclick="event.stopPropagation(); generarActaReunion(${indiceReal})" style="padding:3px 8px;font-size:0.75em;width:100%;">📄 Acta</button>
                </div>
            </td>
        </tr>
        `;
    }).join('');
}

async function recargarReuniones() {
    const tbody = document.getElementById('bodyReuniones');
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:40px;color:#666;">🔄 Recargando...</td></tr>';
    
    if (CONFIG.urlReuniones) {
        const datos = await cargarDatosDesdeGoogleSheets(CONFIG.urlReuniones);
        if (datos && datos.length > 0) {
            datosReuniones = datos;
            cargarTablaReuniones();
            actualizarEstadisticasReuniones();
            mostrarAlerta('alertReuniones', `✅ ${datos.length} reuniones recargadas`);
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:40px;color:#dc3545;">⚠️ No se pudieron cargar los datos</td></tr>';
        }
    }
}

function verDetalleReunion(index) {
    const r = datosReuniones[index];
    const estudiante = r['Nombre Estudiante'] || r.estudiante || '';
    const curso = r['Curso'] || r.curso || '';
    const fecha = r['Fecha y Hora'] || r.fecha || '';
    const tipo = r['Tipo'] || r.tipo || 'Presencial';
    const padrePresente = r['Padre/Madre Presente'] || r.padrePresente || '';
    const nombrePadre = r['Nombre Padre/Madre'] || r.nombrePadre || '';
    const personal = r['Personal UGC'] || r.personal || '';
    const motivo = r['Motivo'] || r.motivo || '';
    const situacion = r['Situación Tratada'] || r.situacion || '';
    const acuerdos = r['Acuerdos Establecidos'] || r.acuerdos || '';
    const estado = r['Estado'] || r.estado || '';
    const fechaSeg = r['Fecha Seguimiento'] || r.fechaSeguimiento || '';
    const observaciones = r['Observaciones'] || r.observaciones || '';
    const asistio = r['Asistió'] || r['asistio'] || r.asistio || 'No';
    const esOscuro = document.body.classList.contains('dark-mode');
    
    // Icono según tipo
    const iconoTipo = tipo === 'Llamada telefónica' ? '📞' : '🏫';
    
    // Calcular número de reunión en orden cronológico
    const reunionesEstudiante = datosReuniones
        .filter(reunion => {
            const est = reunion['Nombre Estudiante'] || reunion.estudiante || '';
            return est.toLowerCase() === estudiante.toLowerCase();
        })
        .sort((a, b) => {
            const fechaA = new Date(a['Fecha y Hora'] || a.fecha || '');
            const fechaB = new Date(b['Fecha y Hora'] || b.fecha || '');
            return fechaA - fechaB;
        });
    
    const numeroReunion = reunionesEstudiante.findIndex(reunion => reunion === r) + 1;
    
    // Separar acuerdos en lista
    const acuerdosLista = acuerdos.split('\n').filter(a => a.trim()).map((acuerdo, i) => {
        const textoLimpio = acuerdo.replace(/^\d+[\.\)]\s*/, '').trim();
        return `
            <div style="background:white;padding:12px;margin-bottom:8px;border-radius:6px;border-left:3px solid #2a5298;">
                <strong>${i + 1}.</strong> ${textoLimpio}
            </div>`;
    }).join('');
    
    // Crear o actualizar sección de detalle debajo de la tabla
    let detalleSection = document.getElementById('detalleReunionSection');
    if (!detalleSection) {
        detalleSection = document.createElement('div');
        detalleSection.id = 'detalleReunionSection';
        detalleSection.style.marginTop = '30px';
        document.querySelector('#bodyReuniones').parentElement.parentElement.appendChild(detalleSection);
    }
    
    const detalleHTML = `
        <div style="padding:20px;background:linear-gradient(135deg, #28a745 0%, #20c997 100%);border-radius:10px;margin-bottom:15px;">
            <h3 style="color:white;margin:0;">✨ Vista Detallada de Reunión (Al hacer clic en "Ver")</h3>
        </div>
        
        <div style="background:white;padding:20px;border-radius:8px;margin-bottom:15px;box-shadow:0 2px 8px rgba(0,0,0,0.1);">
            <h4 style="color:#28a745;margin-bottom:15px;">📅 Reunión del ${fecha ? new Date(fecha).toLocaleDateString('es-DO') + ' - ' + new Date(fecha).toLocaleTimeString('es-DO', {hour:'2-digit',minute:'2-digit'}) : '-'}</h4>
            <p><strong>Tipo:</strong> ${iconoTipo} ${tipo}</p>
            <p><strong>Estudiante:</strong> ${estudiante} (${curso})</p>
            <p><strong>Presente:</strong> ${nombrePadre || padrePresente} (${padrePresente})</p>
            <p><strong>¿Asistió?:</strong> <span style="color:${asistio === 'Sí' ? '#10b981' : '#9ca3af'};font-weight:600;">${asistio === 'Sí' ? '✅ Sí' : '❌ No'}</span></p>
            <p><strong>Reunión #${numeroReunion}</strong> con este padre/madre</p>
            <p><strong>Personal UGC:</strong> ${personal}</p>
            <p><strong>Motivo:</strong> ${motivo}</p>
            ${situacion ? `<p><strong>Situación:</strong> ${situacion}</p>` : ''}
        </div>
        
        <div style="background:#f8f9fa;padding:15px;border-radius:8px;margin-bottom:15px;">
            <h4 style="margin-bottom:10px;">📋 Acuerdos Establecidos:</h4>
            ${acuerdosLista}
        </div>
        
        <div style="padding:15px;background:${esOscuro ? '#0f172a' : (estado === 'Cumplido' ? '#d4edda' : estado === 'En seguimiento' ? '#d1ecf1' : '#f8d7da')};border-radius:8px;margin-bottom:15px;">
            <p><strong>Estado:</strong> <span style="color:${esOscuro ? (estado === 'Cumplido' ? '#34d399' : estado === 'En seguimiento' ? '#38bdf8' : '#f87171') : (estado === 'Cumplido' ? '#155724' : estado === 'En seguimiento' ? '#0c5460' : '#721c24')}">${estado}</span></p>
            ${fechaSeg ? `<p><strong>Seguimiento:</strong> ${new Date(fechaSeg).toLocaleDateString('es-DO')}</p>` : ''}
            ${observaciones ? `<p><strong>Observaciones:</strong> ${observaciones}</p>` : ''}
        </div>
        
        <button class="btn btn-success" onclick="generarActaReunion(${index})">📄 Generar Acta de esta Reunión</button>
        <button class="btn" onclick="ocultarDetalleReunion()" style="background:#6c757d;color:white;margin-left:10px;">✕ Cerrar</button>
    `;
    
    detalleSection.innerHTML = detalleHTML;
    detalleSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function ocultarDetalleReunion() {
    const detalleSection = document.getElementById('detalleReunionSection');
    if (detalleSection) {
        detalleSection.innerHTML = '';
    }
}

function generarActaReunion(index) {
    const r = datosReuniones[index];
    generarActaPDF(r);
}

function generarActaPDF(reunion) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const estudiante = reunion['Nombre Estudiante'] || reunion.estudiante || '';
    const startY = agregarEncabezadoCENSA(doc, 'Acta de Acuerdos y Compromisos');
    
    let yPos = startY + 5;
    
    // Título
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('REUNIÓN CON PADRES/TUTORES', 105, yPos, { align: 'center' });
    yPos += 10;
    
    // Información de la reunión
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    
    const fecha = reunion['Fecha y Hora'] || reunion.fecha || '';
    const tipo = reunion['Tipo'] || reunion.tipo || 'Presencial';
    const curso = reunion['Curso'] || reunion.curso || '';
    const padrePresente = reunion['Padre/Madre Presente'] || reunion.padrePresente || '';
    const nombrePadre = reunion['Nombre Padre/Madre'] || reunion.nombrePadre || '';
    const personal = reunion['Personal UGC'] || reunion.personal || '';
    const motivo = reunion['Motivo'] || reunion.motivo || '';
    
    doc.text(`Fecha: ${fecha ? new Date(fecha).toLocaleString('es-DO') : '-'}`, 14, yPos);
    yPos += 6;
    doc.text(`Tipo de reunión: ${tipo}`, 14, yPos);
    yPos += 6;
    doc.text(`Estudiante: ${estudiante}`, 14, yPos);
    yPos += 6;
    doc.text(`Curso: ${curso}`, 14, yPos);
    yPos += 6;
    doc.text(`Presente en la reunión: ${nombrePadre || padrePresente} (${padrePresente})`, 14, yPos);
    yPos += 6;
    doc.text(`Personal UGC/Docente: ${personal}`, 14, yPos);
    yPos += 10;
    
    // Motivo
    doc.setFont('helvetica', 'bold');
    doc.text('Motivo de la Reunión:', 14, yPos);
    yPos += 5;
    doc.setFont('helvetica', 'normal');
    doc.text(motivo, 14, yPos);
    yPos += 10;
    
    // Situación tratada
    const situacion = reunion['Situación Tratada'] || reunion.situacion || '';
    if (situacion) {
        doc.setFont('helvetica', 'bold');
        doc.text('Situación Tratada:', 14, yPos);
        yPos += 5;
        doc.setFont('helvetica', 'normal');
        const situacionLineas = doc.splitTextToSize(situacion, 180);
        doc.text(situacionLineas, 14, yPos);
        yPos += (situacionLineas.length * 5) + 5;
    }
    
    // Acuerdos
    if (yPos > 240) {
        doc.addPage();
        yPos = 20;
    }
    
    doc.setFont('helvetica', 'bold');
    doc.text('ACUERDOS Y COMPROMISOS ESTABLECIDOS:', 14, yPos);
    yPos += 7;
    
    const acuerdos = reunion['Acuerdos Establecidos'] || reunion.acuerdos || '';
    doc.setFont('helvetica', 'normal');
    const acuerdosLineas = doc.splitTextToSize(acuerdos, 180);
    doc.text(acuerdosLineas, 14, yPos);
    yPos += (acuerdosLineas.length * 5) + 10;
    
    // Fecha de seguimiento
    const fechaSeg = reunion['Fecha Seguimiento'] || reunion.fechaSeguimiento || '';
    if (fechaSeg) {
        if (yPos > 250) {
            doc.addPage();
            yPos = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.text(`Fecha de seguimiento: ${new Date(fechaSeg).toLocaleDateString('es-DO')}`, 14, yPos);
        yPos += 10;
    }
    
    // Firmas
    if (yPos > 230) {
        doc.addPage();
        yPos = 20;
    }
    
    yPos += 20;
    
    doc.setFont('helvetica', 'normal');
    doc.line(20, yPos, 90, yPos);
    doc.line(120, yPos, 190, yPos);
    doc.text('Padre/Madre/Tutor', 55, yPos + 5, { align: 'center' });
    doc.text('Personal UGC/Docente', 155, yPos + 5, { align: 'center' });
    
    // Pie de página
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, 285);
    
    doc.save(`Acta_Reunion_${estudiante.replace(/ /g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
}

function exportarReunionesPDF() {
    // Obtener filtros actuales
    const buscar = document.getElementById('buscarReunion')?.value.toLowerCase().trim() || '';
    const curso = document.getElementById('filtrarCursoReunion')?.value || '';
    const estado = document.getElementById('filtrarEstadoReunion')?.value || '';
    
    // Filtrar reuniones según búsqueda actual
    let reunionesAExportar = datosReuniones.filter(esAnioActivo);
    
    if (buscar || curso || estado) {
        reunionesAExportar = datosReuniones.filter(r => {
            if (!esAnioActivo(r)) return false;
            const estudiante = (r['Nombre Estudiante'] || r.estudiante || '').toLowerCase();
            const nombrePadre = (r['Nombre Padre/Madre'] || r.nombrePadre || '').toLowerCase();
            const cursoR = r['Curso'] || r.curso || '';
            const estadoR = r['Estado'] || r.estado || '';
            
            const coincideBusqueda = !buscar || estudiante.includes(buscar) || nombrePadre.includes(buscar);
            const coincideCurso = !curso || cursoR === curso;
            const coincideEstado = !estado || estadoR === estado;
            
            return coincideBusqueda && coincideCurso && coincideEstado;
        });
    }
    
    if (reunionesAExportar.length === 0) {
        alert('No hay reuniones para exportar con los filtros aplicados');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    
    const startY = agregarEncabezadoCENSA(doc, 'Reporte de Reuniones con Padres');
    
    const tableData = reunionesAExportar.map(r => [
        (r['Fecha y Hora'] || r.fecha) ? new Date(r['Fecha y Hora'] || r.fecha).toLocaleDateString('es-DO') : '',
        r['Nombre Estudiante'] || r.estudiante || '',
        r['Curso'] || r.curso || '',
        r['Nombre Padre/Madre'] || r.nombrePadre || '',
        (r['Asistió'] || r['asistio'] || r.asistio || 'No') === 'Sí' ? 'Sí' : 'No',
        r['Motivo'] || r.motivo || '',
        r['Estado'] || r.estado || '',
        (r['Fecha Seguimiento'] || r.fechaSeguimiento) ? new Date(r['Fecha Seguimiento'] || r.fechaSeguimiento).toLocaleDateString('es-DO') : '-'
    ]);
    
    doc.autoTable({
        startY: startY,
        head: [['Fecha', 'Estudiante', 'Curso', 'Padre/Madre', 'Asistió', 'Motivo', 'Estado', 'Seguimiento']],
        body: tableData,
        theme: 'grid',
        headStyles: { 
            fillColor: [30, 58, 138],
            fontSize: 8,
            fontStyle: 'bold'
        },
        styles: { 
            fontSize: 7,
            cellPadding: 2
        },
        columnStyles: {
            0: { cellWidth: 22 },
            1: { cellWidth: 40 },
            2: { cellWidth: 18 },
            3: { cellWidth: 40 },
            4: { cellWidth: 18 },
            5: { cellWidth: 45 },
            6: { cellWidth: 25 },
            7: { cellWidth: 22 }
        }
    });
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(8);
    doc.text(`Total de reuniones: ${reunionesAExportar.length}${buscar || curso || estado ? ' (filtradas)' : ''}`, 14, finalY);
    doc.text(`Generado el: ${new Date().toLocaleString('es-DO')}`, 14, finalY + 5);
    
    doc.save(`Reuniones_CENSA_${new Date().toISOString().split('T')[0]}.pdf`);
}

// ==========================================
// BÚSQUEDA GLOBAL
// ==========================================

function realizarBusquedaGlobal() {
    const input = document.getElementById('globalSearchInput');
    const clearIcon = document.getElementById('clearSearch');
    const resultsContainer = document.getElementById('globalSearchResults');
    
    if (!input || !resultsContainer) {
        console.error('Elementos de búsqueda no encontrados');
        return;
    }
    
    const query = input.value.toLowerCase().trim();
    
    // Mostrar/ocultar icono de limpiar
    if (query.length > 0) {
        if (clearIcon) clearIcon.style.display = 'block';
    } else {
        if (clearIcon) clearIcon.style.display = 'none';
        resultsContainer.style.display = 'none';
        return;
    }
    
    if (query.length < 2) {
        resultsContainer.style.display = 'none';
        return;
    }
    
    console.log('Buscando:', query);
    console.log('Datos disponibles:', {
        incidencias: datosIncidencias.length,
        tardanzas: datosTardanzas.length,
        reuniones: datosReuniones.length,
        contactos: datosContactos.length
    });
    
    let resultados = [];
    
    // Buscar en incidencias
    datosIncidencias.forEach(inc => {
        const estudiante = (inc['Nombre Estudiante'] || inc.estudiante || '').toLowerCase();
        const descripcion = (inc['Descripción'] || inc.descripcion || '').toLowerCase();
        if (estudiante.includes(query) || descripcion.includes(query)) {
            resultados.push({
                tipo: 'incidencia',
                tipoLabel: '📋 Incidencia',
                titulo: inc['Descripción'] || inc.descripcion || 'Sin descripción',
                meta: `${inc['Nombre Estudiante'] || inc.estudiante || 'Sin nombre'} - ${inc['Fecha'] || 'Sin fecha'}`,
                data: inc
            });
        }
    });
    
    // Buscar en tardanzas
    datosTardanzas.forEach(tard => {
        const estudiante = (tard['Nombre Estudiante'] || tard.estudiante || '').toLowerCase();
        if (estudiante.includes(query)) {
            resultados.push({
                tipo: 'tardanza',
                tipoLabel: '⏰ Tardanza',
                titulo: `Tardanza de ${tard['Nombre Estudiante'] || tard.estudiante}`,
                meta: `${tard['Fecha'] || 'Sin fecha'} - ${tard['Hora'] || 'Sin hora'}`,
                data: tard
            });
        }
    });
    
    // Buscar en reuniones
    datosReuniones.forEach(reun => {
        if (!esAnioActivo(reun)) return;  // solo año activo
        const estudiante = (reun['Nombre Estudiante'] || reun.estudiante || '').toLowerCase();
        const padre = (reun['Nombre Padre/Madre'] || reun.nombrePadre || '').toLowerCase();
        if (estudiante.includes(query) || padre.includes(query)) {
            resultados.push({
                tipo: 'reunion',
                tipoLabel: '🤝 Reunión',
                titulo: `Reunión con ${reun['Nombre Padre/Madre'] || reun.nombrePadre || 'padre/madre'}`,
                meta: `${reun['Nombre Estudiante'] || reun.estudiante} - ${reun['Fecha y Hora'] || reun.fecha || 'Sin fecha'}`,
                data: reun
            });
        }
    });
    
    // Buscar en contactos
    datosContactos.forEach(cont => {
        const estudiante = (cont['Nombre Estudiante'] || cont['Mombre Estudiante'] || cont.estudiante || '').toLowerCase();
        if (estudiante.includes(query)) {
            resultados.push({
                tipo: 'contacto',
                tipoLabel: '📞 Contacto',
                titulo: `Contactos de ${cont['Nombre Estudiante'] || cont['Mombre Estudiante'] || cont.estudiante}`,
                meta: `Tel. Madre: ${cont['Contacto Madre'] || 'N/A'} - Tel. Padre: ${cont['Contacto Padre'] || 'N/A'}`,
                data: cont
            });
        }
    });
    
    // Limitar a 10 resultados
    resultados = resultados.slice(0, 10);
    
    if (resultados.length === 0) {
        resultsContainer.innerHTML = '<div class="search-result-item"><div class="search-result-meta" style="text-align:center;color:#9ca3af;">No se encontraron resultados</div></div>';
        resultsContainer.style.display = 'block';
        return;
    }
    
    let html = '';
    resultados.forEach(r => {
        html += `
            <div class="search-result-item" onclick="abrirDesdeBusqueda('${r.tipo}', ${JSON.stringify(r.data).replace(/'/g, "\\'")})">
                <span class="search-result-type ${r.tipo}">${r.tipoLabel}</span>
                <div class="search-result-title">${r.titulo}</div>
                <div class="search-result-meta">${r.meta}</div>
            </div>
        `;
    });
    
    resultsContainer.innerHTML = html;
    resultsContainer.style.display = 'block';
}

function limpiarBusquedaGlobal() {
    document.getElementById('globalSearchInput').value = '';
    document.getElementById('clearSearch').style.display = 'none';
    document.getElementById('globalSearchResults').style.display = 'none';
}

function mostrarResultadosBusqueda() {
    const query = document.getElementById('globalSearchInput').value;
    if (query.length >= 2) {
        document.getElementById('globalSearchResults').style.display = 'block';
    }
}

function abrirDesdeBusqueda(tipo, data) {
    limpiarBusquedaGlobal();
    // Aquí puedes agregar lógica para abrir el módulo específico con el dato seleccionado
    alert(`Abrir ${tipo}: ${JSON.stringify(data, null, 2)}`);
}

// Cerrar resultados al hacer clic fuera
document.addEventListener('click', function(e) {
    const searchContainer = document.querySelector('.global-search');
    if (searchContainer && !searchContainer.contains(e.target)) {
        document.getElementById('globalSearchResults').style.display = 'none';
    }
});


// ==========================================
// ==========================================
// SISTEMA DE NOTIFICACIONES
// ==========================================

// ========================================
// SISTEMA DE NOTIFICACIONES
// ========================================
// NOTA: El sistema de notificaciones ahora está implementado en notificaciones-sheets.js
// Este archivo solo mantiene las funciones auxiliares necesarias

// Función para mostrar modal de confirmación bonito
function mostrarModalConfirmacion(titulo, mensaje, mostrarCancelar, callbackConfirmar, textoConfirmar = 'Confirmar') {
    // Crear overlay
    const overlay = document.createElement('div');
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.5);
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        animation: fadeIn 0.2s ease;
    `;
    
    // Crear modal
    const modal = document.createElement('div');
    modal.style.cssText = `
        background: white;
        border-radius: 16px;
        padding: 0;
        max-width: 450px;
        width: 90%;
        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        animation: slideUp 0.3s ease;
        overflow: hidden;
    `;
    
    modal.innerHTML = `
        <div style="background: linear-gradient(135deg, #000000 0%, #1a1a1a 100%); padding: 24px; color: white;">
            <h3 style="margin: 0; font-size: 1.3em; display: flex; align-items: center; gap: 10px;">
                ${titulo}
            </h3>
        </div>
        <div style="padding: 24px;">
            <p style="margin: 0 0 24px 0; color: #374151; line-height: 1.6; font-size: 1em;">
                ${mensaje}
            </p>
            <div style="display: flex; gap: 12px; justify-content: flex-end;">
                ${mostrarCancelar ? `
                    <button id="btnCancelarModal" style="
                        padding: 12px 24px;
                        border: 2px solid #e5e7eb;
                        background: white;
                        color: #6b7280;
                        border-radius: 8px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.2s;
                        font-size: 0.95em;
                    ">
                        Cancelar
                    </button>
                ` : ''}
                <button id="btnConfirmarModal" style="
                    padding: 12px 24px;
                    border: none;
                    background: ${mostrarCancelar ? '#dc2626' : '#059669'};
                    color: white;
                    border-radius: 8px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s;
                    font-size: 0.95em;
                ">
                    ${textoConfirmar}
                </button>
            </div>
        </div>
    `;
    
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    
    // Agregar animaciones CSS
    const style = document.createElement('style');
    style.textContent = `
        @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        @keyframes fadeOut {
            from { opacity: 1; }
            to { opacity: 0; }
        }
        @keyframes slideUp {
            from { transform: translateY(20px); opacity: 0; }
            to { transform: translateY(0); opacity: 1; }
        }
        #btnCancelarModal:hover {
            background: #f3f4f6;
            border-color: #d1d5db;
        }
        #btnConfirmarModal:hover {
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
    `;
    document.head.appendChild(style);
    
    // Event listeners
    const btnConfirmar = document.getElementById('btnConfirmarModal');
    const btnCancelar = document.getElementById('btnCancelarModal');
    
    function cerrarModal() {
        overlay.style.animation = 'fadeOut 0.2s ease';
        setTimeout(() => {
            document.body.removeChild(overlay);
            document.head.removeChild(style);
        }, 200);
    }
    
    btnConfirmar.addEventListener('click', () => {
        cerrarModal();
        if (callbackConfirmar) callbackConfirmar();
    });
    
    if (btnCancelar) {
        btnCancelar.addEventListener('click', cerrarModal);
    }
    
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            cerrarModal();
        }
    });
}

// Función para mostrar notificación toast (pequeño mensaje temporal)
function mostrarNotificacionToast(mensaje) {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed;
        bottom: 30px;
        right: 30px;
        background: #059669;
        color: white;
        padding: 16px 24px;
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(5, 150, 105, 0.4);
        z-index: 100000;
        font-weight: 600;
        animation: slideInRight 0.3s ease;
    `;
    toast.textContent = mensaje;
    
    const styleToast = document.createElement('style');
    styleToast.textContent = `
        @keyframes slideInRight {
            from { transform: translateX(400px); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideOutRight {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(400px); opacity: 0; }
        }
    `;
    document.head.appendChild(styleToast);
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideOutRight 0.3s ease';
        setTimeout(() => {
            if (toast.parentNode) {
                document.body.removeChild(toast);
                document.head.removeChild(styleToast);
            }
        }, 300);
    }, 3000);
}

// ========================================
// FIN SISTEMA DE NOTIFICACIONES
// ========================================


// CARGA AUTOMÁTICA DE DATOS AL INICIO
// ==========================================

async function cargarTodosDatosAlInicio() {
    console.log('🔄 Cargando todos los datos al iniciar...');

    // Leer primero el año activo (hoja Config) para que las cargas y
    // los registros usen el año correcto.
    await cargarConfig();
    inicializarSelectorAnio();

    const loadingText = document.getElementById('loadingText');
    const loadingScreen = document.getElementById('loadingScreen');
    
    // Usar CONFIG directamente (ya tiene las URLs hardcodeadas)
    console.log('✅ Configuración encontrada:', CONFIG);
    
    const promesas = [];
    
    // Cargar Estudiantes
    if (CONFIG.urlEstudiantes) {
        if (loadingText) loadingText.textContent = '📥 Cargando estudiantes...';
        console.log('📥 Cargando estudiantes...');
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlEstudiantes)
                .then(datos => {
                    if (datos && datos.length > 0) {
                        datosEstudiantes = datos;
                        console.log(`✅ ${datos.length} estudiantes cargados`);
                    }
                })
                .catch(err => console.error('❌ Error cargando estudiantes:', err))
        );
    }
    
    // Cargar Incidencias
    if (CONFIG.urlIncidencias) {
        if (loadingText) loadingText.textContent = '📥 Cargando incidencias...';
        console.log('📥 Cargando incidencias...');
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlIncidencias)
                .then(datos => {
                    if (datos && datos.length > 0) {
                        datosIncidencias = datos;
                        console.log(`✅ ${datos.length} incidencias cargadas`);
                    }
                })
                .catch(err => console.error('❌ Error cargando incidencias:', err))
        );
    }
    
    // Cargar Tardanzas
    if (CONFIG.urlTardanzas) {
        if (loadingText) loadingText.textContent = '📥 Cargando tardanzas...';
        console.log('📥 Cargando tardanzas...');
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlTardanzas)
                .then(datos => {
                    if (datos && datos.length > 0) {
                        datosTardanzas = datos;
                        console.log(`✅ ${datos.length} tardanzas cargadas`);
                    }
                })
                .catch(err => console.error('❌ Error cargando tardanzas:', err))
        );
    }
    
    // Cargar Contactos
    if (CONFIG.urlContactos) {
        if (loadingText) loadingText.textContent = '📥 Cargando contactos...';
        console.log('📥 Cargando contactos...');
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlContactos)
                .then(datos => {
                    if (datos && datos.length > 0) {
                        datosContactos = datos;
                        console.log(`✅ ${datos.length} contactos cargados`);
                    }
                })
                .catch(err => console.error('❌ Error cargando contactos:', err))
        );
    }
    
    // Cargar Reuniones
    if (CONFIG.urlReuniones) {
        if (loadingText) loadingText.textContent = '📥 Cargando reuniones...';
        console.log('📥 Cargando reuniones...');
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlReuniones)
                .then(datos => {
                    if (datos && datos.length > 0) {
                        datosReuniones = datos;
                        console.log(`✅ ${datos.length} reuniones cargadas`);
                    }
                })
                .catch(err => console.error('❌ Error cargando reuniones:', err))
        );
    }
    
    // Cargar Estudiantes Condicionales (todas las filas; se filtra por año en memoria)
    if (CONFIG.urlCondicionales) {
        if (loadingText) loadingText.textContent = '📥 Cargando condicionales...';
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlCondicionales)
                .then(datos => {
                    datosCondicionales = Array.isArray(datos) ? datos : [];
                    console.log(`✅ ${datosCondicionales.length} condicionales cargados`);
                })
                .catch(err => console.error('❌ Error cargando condicionales:', err))
        );
    }

    if (CONFIG.urlCitaciones) {
        if (loadingText) loadingText.textContent = '📥 Cargando citaciones...';
        promesas.push(
            cargarDatosDesdeGoogleSheets(CONFIG.urlCitaciones)
                .then(datos => {
                    datosCitaciones = Array.isArray(datos) ? datos : [];
                    console.log(`✅ ${datosCitaciones.length} citaciones cargadas`);
                })
                .catch(err => console.error('❌ Error cargando citaciones:', err))
        );
    }
    
    // Cargar Notas Rápidas
    if (CONFIG.urlNotasRapidas) {
        if (loadingText) loadingText.textContent = '📥 Cargando notas rápidas...';
        console.log('📥 Cargando notas rápidas...');
        
        // Inicializar sistema de notas
        if (typeof inicializarSistemaNotas === 'function') {
            promesas.push(
                new Promise((resolve) => {
                    setTimeout(() => {
                        inicializarSistemaNotas();
                        resolve();
                    }, 500);
                })
            );
        }
    }
    
    if (loadingText) loadingText.textContent = '⏳ Procesando datos...';
    await Promise.all(promesas);
    
    console.log('✅ CARGA COMPLETA. Datos disponibles:', {
        estudiantes: datosEstudiantes.length,
        incidencias: datosIncidencias.length,
        tardanzas: datosTardanzas.length,
        contactos: datosContactos.length,
        reuniones: datosReuniones.length,
        notas: datosNotas.length
    });
    
    // Actualizar alertas después de cargar datos
    if (typeof actualizarAlertas === 'function') actualizarAlertas();
    
    // Ocultar pantalla de carga con animación
    if (loadingText) loadingText.textContent = '✅ ¡Sistema listo!';
    setTimeout(() => {
        if (loadingScreen) {
            loadingScreen.style.opacity = '0';
            loadingScreen.style.transition = 'opacity 0.5s';
            setTimeout(() => {
                loadingScreen.style.display = 'none';
            }, 500);
        }
    }, 500);

    // Fase 5: detección de inicio de año escolar (tras ocultar la pantalla de carga)
    setTimeout(verificarInicioAnioEscolar, 1500);
}

// Función para abrir/cerrar el panel del régimen disciplinario
function toggleRegimenPanel() {
    const panel = document.getElementById('regimenPanel');
    const overlay = document.getElementById('regimenOverlay');
    
    if (panel.classList.contains('active')) {
        panel.classList.remove('active');
        overlay.classList.remove('active');
    } else {
        panel.classList.add('active');
        overlay.classList.add('active');
    }
}

// Cerrar panel al hacer click en el overlay
function closeRegimenPanel() {
    const panel = document.getElementById('regimenPanel');
    const overlay = document.getElementById('regimenOverlay');
    panel.classList.remove('active');
    overlay.classList.remove('active');
}

// Ejecutar carga automática cuando la página se carga
window.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Página cargada. Iniciando carga de datos...');
    cargarTodosDatosAlInicio();
});

// ============================================================
// MODULO DE CONSULTA DE HORARIOS DE MAESTROS
// Los horarios se cargan dinamicamente desde Google Sheets
// ============================================================

// Cache de horarios cargados desde Sheets
let horariosCache = null;

const PERIODOS_HORARIO = [
    { num: 1, inicio: '08:00', fin: '08:50' },
    { num: 2, inicio: '08:50', fin: '09:40' },
    { num: 3, inicio: '09:40', fin: '10:30' },
    { num: 4, inicio: '10:50', fin: '11:40' },
    { num: 5, inicio: '11:40', fin: '12:30' },
    { num: 6, inicio: '13:30', fin: '14:20' },
    { num: 7, inicio: '14:20', fin: '15:10' },
    { num: 8, inicio: '15:10', fin: '16:00' },
];

const DIAS_HORARIO = ['Lu', 'Mar', 'Mi', 'Jue', 'Vie'];

const TODOS_CURSOS_HORARIO = [
    '1roA','1roB','1roC',
    '2doA','2doB','2doC',
    '3roA','3roB','3roC',
    '4toA','4toB','4toC',
    '5toA','5toB','5toC',
    '6toA','6toB','6toC'
];

let intervaloRelojHorario = null;
let cursoHorarioSeleccionado = null;

// ── Helpers de tiempo ──

function getDiaHorarioActual() {
    const d = new Date().getDay();
    if (d === 0 || d === 6) return null;
    return DIAS_HORARIO[d - 1];
}

function getPeriodoHorarioActual() {
    const ahora = new Date();
    const totalMin = ahora.getHours() * 60 + ahora.getMinutes();
    for (const p of PERIODOS_HORARIO) {
        const [ih, im] = p.inicio.split(':').map(Number);
        const [fh, fm] = p.fin.split(':').map(Number);
        if (totalMin >= ih * 60 + im && totalMin < fh * 60 + fm) return p.num;
    }
    return null;
}

// ── Buscar maestro en el cache ──

function getMaestroEnCursoAhora(curso) {
    if (!horariosCache) return null;
    const dia = getDiaHorarioActual();
    const periodo = getPeriodoHorarioActual();
    if (!dia || !periodo) return null;
    for (const [nombre, horario] of Object.entries(horariosCache)) {
        if (horario[dia] && String(horario[dia][String(periodo)]) === curso) {
            return nombre;
        }
    }
    return null;
}

// ── Cargar horarios desde Google Sheets ──
// La hoja "Horarios" tiene columnas: Maestro | Dia | P1 | P2 | P3 | P4 | P5 | P6 | P7 | P8

function cargarHorariosDesdeSheets() {
    const grid = document.getElementById('cursosHorarioGrid');

    if (!CONFIG.urlHorarios) {
        if (grid) grid.innerHTML = '<p style="color:#f59e0b;font-size:0.9em;">⚠️ URL de Horarios no configurada.</p>';
        return;
    }

    if (grid) grid.innerHTML = '<p style="color:#6b7280;font-size:0.9em;">⏳ Cargando horarios...</p>';

    // Llamada directa con fetch porque el Apps Script de horarios
    // devuelve { success: true, data: [...] }, no un array directo
    fetch(CONFIG.urlHorarios)
        .then(function(response) { return response.json(); })
        .then(function(respuesta) {
            // Aceptar tanto { success, data: [...] } como array directo
            const filas = Array.isArray(respuesta) ? respuesta
                        : (respuesta.data && Array.isArray(respuesta.data)) ? respuesta.data
                        : [];

            if (filas.length === 0) {
                console.warn('Horarios: la hoja devolvio 0 filas. Verifica que poblarHorariosIniciales() fue ejecutado.');
                if (grid) grid.innerHTML = '<p style="color:#f59e0b;font-size:0.9em;">⚠️ La hoja de horarios esta vacia. Ejecuta poblarHorariosIniciales() en Apps Script.</p>';
                return;
            }

            // Convertir filas planas → { Maestro: { Dia: { '1'...'8': curso } } }
            const cache = {};
            filas.forEach(function(fila) {
                const maestro = (fila['Maestro'] || '').trim();
                const dia     = (fila['Dia']     || '').trim();
                if (!maestro || !dia) return;
                if (!cache[maestro]) cache[maestro] = {};
                cache[maestro][dia] = {
                    '1': fila['P1'] || null,
                    '2': fila['P2'] || null,
                    '3': fila['P3'] || null,
                    '4': fila['P4'] || null,
                    '5': fila['P5'] || null,
                    '6': fila['P6'] || null,
                    '7': fila['P7'] || null,
                    '8': fila['P8'] || null,
                };
            });

            horariosCache = cache;
            console.log('✅ Horarios cargados:', Object.keys(cache).length, 'maestros,', filas.length, 'filas');
            renderCursosHorario();
        })
        .catch(function(err) {
            console.error('Error cargando horarios:', err);
            if (grid) grid.innerHTML = '<p style="color:#ef4444;font-size:0.9em;">❌ Error de conexion al cargar horarios. Revisa la consola del navegador (F12) para mas detalles.</p>';
        });
}

// ── Render grilla de cursos ──

function renderCursosHorario() {
    const grid = document.getElementById('cursosHorarioGrid');
    if (!grid) return;
    grid.innerHTML = TODOS_CURSOS_HORARIO.map(function(c) {
        return '<button class="curso-horario-btn" onclick="consultarCursoHorario(\'' + c + '\')">' + c + '</button>';
    }).join('');
    // Restaurar seleccion previa si habia
    if (cursoHorarioSeleccionado) {
        consultarCursoHorario(cursoHorarioSeleccionado);
    }
}

// ── Inicializar la seccion ──

function inicializarConsultaHorarios() {
    if (intervaloRelojHorario) clearInterval(intervaloRelojHorario);
    actualizarRelojHorario();
    intervaloRelojHorario = setInterval(actualizarRelojHorario, 1000);
    cargarHorariosDesdeSheets();
}

// ── Reloj en vivo ──

function actualizarRelojHorario() {
    const reloj = document.getElementById('relojHorario');
    const periodoEl = document.getElementById('periodoHorario');
    if (!reloj || !periodoEl) {
        clearInterval(intervaloRelojHorario);
        return;
    }
    const ahora = new Date();
    const hh = String(ahora.getHours()).padStart(2, '0');
    const mm = String(ahora.getMinutes()).padStart(2, '0');
    const ss = String(ahora.getSeconds()).padStart(2, '0');
    reloj.textContent = hh + ':' + mm + ':' + ss;

    const dia = getDiaHorarioActual();
    const periodo = getPeriodoHorarioActual();

    if (!dia) {
        periodoEl.textContent = 'Fin de semana';
    } else if (!periodo) {
        // Detectar si estamos en recreo o almuerzo
        const ahora = new Date();
        const totalMin = ahora.getHours() * 60 + ahora.getMinutes();
        if (totalMin >= 630 && totalMin < 650) {         // 10:30-10:50
            periodoEl.textContent = 'Recreo';
        } else if (totalMin >= 750 && totalMin < 810) {  // 12:30-13:30
            periodoEl.textContent = 'Almuerzo';
        } else if (totalMin < 480) {                      // antes 8:00
            periodoEl.textContent = 'Antes de clases';
        } else {
            periodoEl.textContent = 'Fin de clases';
        }
    } else {
        const p = PERIODOS_HORARIO.find(function(x) { return x.num === periodo; });
        periodoEl.textContent = 'Periodo ' + periodo + '  ' + p.inicio + '-' + p.fin;
    }

    // Auto-refresh resultado si cambio el periodo
    if (cursoHorarioSeleccionado) {
        const prev = document.getElementById('resultadoHorario');
        if (prev && prev.dataset.ultimoPeriodo !== String(periodo)) {
            mostrarResultadoHorario(cursoHorarioSeleccionado);
        }
    }
}

// ── Consultar curso ──

function consultarCursoHorario(curso) {
    cursoHorarioSeleccionado = curso;
    document.querySelectorAll('.curso-horario-btn').forEach(function(btn) {
        btn.classList.toggle('activo', btn.textContent.trim() === curso);
    });
    mostrarResultadoHorario(curso);
}

// ── Mostrar resultado ──

function mostrarResultadoHorario(curso) {
    const contenedor = document.getElementById('resultadoHorario');
    if (!contenedor) return;

    const dia = getDiaHorarioActual();
    const periodo = getPeriodoHorarioActual();
    const maestro = getMaestroEnCursoAhora(curso);

    contenedor.dataset.ultimoPeriodo = String(periodo);
    contenedor.style.display = 'block';

    let html = '';

    if (!horariosCache) {
        html = '<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:16px 20px;color:#92400e;">⏳ Los horarios aun se estan cargando...</div>';
    } else if (!dia) {
        html = '<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:16px 20px;color:#92400e;">🌅 Hoy es fin de semana, no hay clases programadas.</div>';
    } else if (!periodo) {
        html = '<div style="background:#f3f4f6;border:1px solid #d1d5db;border-radius:10px;padding:16px 20px;color:#6b7280;">🕐 Fuera del horario de clases.</div>';
    } else if (!maestro) {
        const p = PERIODOS_HORARIO.find(function(x) { return x.num === periodo; });
        html = '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px 20px;">'
             + '<div style="font-size:0.8em;color:#991b1b;font-weight:600;margin-bottom:6px;">PERIODO ' + periodo + ' &bull; ' + p.inicio + '-' + p.fin + ' &bull; ' + dia + '</div>'
             + '<div style="color:#7f1d1d;">📭 Ningun docente tiene clase asignada en <strong>' + curso + '</strong> en este periodo.</div></div>';
    } else {
        const p = PERIODOS_HORARIO.find(function(x) { return x.num === periodo; });
        html = '<div style="background:#f0fdf4;border:2px solid #10b981;border-radius:12px;padding:20px 24px;">'
             + '<div style="font-size:0.78em;color:#059669;font-weight:700;letter-spacing:1px;margin-bottom:10px;">PERIODO ' + periodo + ' &bull; ' + p.inicio + '-' + p.fin + ' &bull; ' + dia + '</div>'
             + '<div style="display:flex;align-items:center;gap:14px;">'
             + '<div style="width:52px;height:52px;background:linear-gradient(135deg,#1e3c72,#059669);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:1.5em;flex-shrink:0;">&#128104;&#8205;&#127979;</div>'
             + '<div><div style="font-size:1.2em;font-weight:700;color:#065f46;">' + maestro + '</div>'
             + '<div style="font-size:0.85em;color:#6b7280;margin-top:3px;">Docente asignado al curso <strong style=\"color:#065f46;\">' + curso + '</strong> ahora mismo</div>'
             + '</div></div></div>';
    }

    contenedor.innerHTML = html;
}

// ============================================================
// GRÁFICO DE INCIDENCIAS POR CURSO
// ============================================================

const TODOS_CURSOS_GRAFICO = [
    '1roA','1roB','1roC',
    '2doA','2doB','2doC',
    '3roA','3roB','3roC',
    '4toA','4toB','4toC',
    '5toA','5toB','5toC',
    '6toA','6toB','6toC'
];

function filtrarIncidenciasPorPeriodo() {
    const filtro = (document.getElementById('filtroPeriodoCurso') || {}).value || 'todo';
    const ahora = new Date();

    return datosIncidencias.filter(function(inc) {
        if (filtro === 'todo') return true;
        const fecha = new Date(inc['Fecha y Hora'] || inc.fecha || '');
        if (isNaN(fecha)) return true;
        if (filtro === 'mes') {
            return fecha.getMonth() === ahora.getMonth() && fecha.getFullYear() === ahora.getFullYear();
        }
        if (filtro === 'trimestre') {
            const tresMesesAtras = new Date(ahora.getFullYear(), ahora.getMonth() - 2, 1);
            return fecha >= tresMesesAtras;
        }
        return true;
    });
}

function calcularDatosCursos() {
    const incidencias = filtrarIncidenciasPorPeriodo();
    const orden = (document.getElementById('filtroOrdenCurso') || {}).value || 'total';

    const datos = TODOS_CURSOS_GRAFICO.map(function(curso) {
        const inc = incidencias.filter(function(i) {
            return (i['Curso'] || i.curso || '') === curso;
        });

        const leves     = inc.filter(function(i) { return (i['Tipo de falta'] || '') === 'Leve'; }).length;
        const graves    = inc.filter(function(i) { return (i['Tipo de falta'] || '') === 'Grave'; }).length;
        const muyGraves = inc.filter(function(i) { return (i['Tipo de falta'] || '') === 'Muy Grave'; }).length;
        const total     = leves + graves + muyGraves;

        // Estudiantes únicos con al menos una incidencia
        const estudiantesSet = new Set();
        inc.forEach(function(i) {
            const nombre = (i['Nombre Estudiante'] || i['Estudiante'] || i.estudiante || '').trim();
            if (nombre) estudiantesSet.add(nombre);
        });
        const afectados = estudiantesSet.size;

        // Índice de riesgo — tres componentes con igual peso (cada uno 0-1, suma máx = 3):
        //
        // 1. GRAVEDAD: promedio ponderado de las faltas del curso
        //    (Muy Grave=3, Grave=2, Leve=1) / 3  → 0 a 1
        //    Refleja qué tan graves son las faltas en promedio
        //
        // 2. COBERTURA: afectados / total de estudiantes del curso → 0 a 1
        //    Refleja qué proporción del curso tiene problemas
        //    Usa datosEstudiantes para saber el tamaño real del curso
        //
        // 3. REINCIDENCIA: faltas por estudiante afectado, normalizada → 0 a 1
        //    Refleja si los estudiantes con faltas son reincidentes
        //    Se normaliza contra un máximo razonable de 5 faltas por alumno
        //
        // Los tres componentes se promedian → score 0-1 → se normaliza a % en renderGraficoCursos

        // ── Índice de Riesgo en escala absoluta fija (0–100%) ──
        // Puntos ponderados: Muy Grave=3, Grave=2, Leve=1
        // Cobertura: proporción del curso afectada
        // Referencia fija evita que cursos con pocas faltas marquen 100%
        const puntosPonderados = muyGraves * 3 + graves * 2 + leves * 1;

        const totalEstCurso = datosEstudiantes.filter(function(e) {
            return (e['Curso'] || e.curso || '') === curso;
        }).length;
        const tamCurso = totalEstCurso > 0 ? totalEstCurso : 30;
        const cobertura = Math.min(afectados / tamCurso, 1);

        const scoreRaw = puntosPonderados * (1 + cobertura);
        const REFERENCIA_CRITICA = tamCurso * 2;
        const indiceRaw = scoreRaw / REFERENCIA_CRITICA;

        return { curso, leves, graves, muyGraves, total, afectados, indiceRaw };
    });

    // Ordenar
    if (orden === 'total')      datos.sort(function(a, b) { return b.total - a.total; });
    if (orden === 'afectados')  datos.sort(function(a, b) { return b.afectados - a.afectados; });
    if (orden === 'nombre')     datos.sort(function(a, b) { return a.curso.localeCompare(b.curso); });

    // Convertir a % absoluto, cappear a 100
    datos.forEach(function(d) { d.indice = Math.min(Math.round(d.indiceRaw * 100), 100); });

    return datos;
}

function renderGraficoCursos() {
    const container = document.getElementById('graficoCursosContainer');
    const tbody     = document.getElementById('tablaCursosBody');
    if (!container) return;

    const datos = calcularDatosCursos();
    const conDatos = datos.filter(function(d) { return d.total > 0; });

    // ── Actualizar tarjetas de resumen ──
    const totalLeves     = datos.reduce(function(s, d) { return s + d.leves; }, 0);
    const totalGraves    = datos.reduce(function(s, d) { return s + d.graves; }, 0);
    const totalMuyGraves = datos.reduce(function(s, d) { return s + d.muyGraves; }, 0);
    const totalAfectados = (function() {
        const inc = filtrarIncidenciasPorPeriodo();
        const s = new Set();
        inc.forEach(function(i) { const n = (i['Nombre Estudiante'] || i['Estudiante'] || i.estudiante || '').trim(); if (n) s.add(n); });
        return s.size;
    })();
    const cursoTop = conDatos.length > 0 ? conDatos.reduce(function(a, b) { return b.indice > a.indice ? b : a; }).curso : '—';

    const el = function(id) { return document.getElementById(id); };
    if (el('resumenLeves'))     el('resumenLeves').textContent     = totalLeves;
    if (el('resumenGraves'))    el('resumenGraves').textContent    = totalGraves;
    if (el('resumenMuyGraves')) el('resumenMuyGraves').textContent = totalMuyGraves;
    if (el('resumenAfectados')) el('resumenAfectados').textContent = totalAfectados;
    if (el('resumenCursoTop'))  el('resumenCursoTop').textContent  = cursoTop;

    // ── Gráfico de barras SVG ──
    if (conDatos.length === 0) {
        container.innerHTML = '<p style="text-align:center;color:#9ca3af;padding:40px 20px;">No hay incidencias registradas para el período seleccionado.</p>';
    } else {
        const esOscuro = document.body.classList.contains('dark-mode');
        const colTxtBarra = esOscuro ? '#cbd5e1' : '#555';
        const colCurso    = esOscuro ? '#e2e8f0' : '#374151';
        const colGuiaTxt  = esOscuro ? '#94a3b8' : '#9ca3af';
        const colGuiaLine = esOscuro ? '#334155' : '#e5e7eb';
        const maxVal = Math.max.apply(null, conDatos.map(function(d) { return Math.max(d.leves, d.graves, d.muyGraves, 1); }));
        const barW = 16, gap = 6, groupGap = 18;
        const groupW = barW * 3 + gap * 2 + groupGap;
        const chartH = 180, labelH = 36, topPad = 20;
        const totalW = conDatos.length * groupW + 40;

        var svgBars = '';
        conDatos.forEach(function(d, i) {
            const x = 20 + i * groupW;

            function bar(val, color, offset) {
                if (val === 0) return '';
                const h = Math.max(2, Math.round((val / maxVal) * chartH));
                const y = topPad + chartH - h;
                return '<rect x="' + (x + offset) + '" y="' + y + '" width="' + barW + '" height="' + h + '" fill="' + color + '" rx="3">' +
                       '<title>' + val + '</title></rect>' +
                       '<text x="' + (x + offset + barW / 2) + '" y="' + (y - 4) + '" text-anchor="middle" font-size="9" fill="' + colTxtBarra + '">' + (val > 0 ? val : '') + '</text>';
            }

            svgBars += bar(d.leves,     '#22c55e', 0);
            svgBars += bar(d.graves,    '#eab308', barW + gap);
            svgBars += bar(d.muyGraves, '#ef4444', (barW + gap) * 2);

            // Estudiantes afectados como círculo bajo el label
            if (d.afectados > 0) {
                const cx = x + groupW / 2 - groupGap / 2;
                const cy = topPad + chartH + labelH - 6;
                svgBars += '<circle cx="' + cx + '" cy="' + cy + '" r="9" fill="#7c3aed" opacity="0.85"/>';
                svgBars += '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="9" fill="white" font-weight="bold">' + d.afectados + '</text>';
            }

            // Curso label
            svgBars += '<text x="' + (x + groupW / 2 - groupGap / 2) + '" y="' + (topPad + chartH + 14) + '" text-anchor="middle" font-size="10" fill="' + colCurso + '" font-weight="600">' + d.curso + '</text>';
        });

        // Líneas guía horizontales
        var guias = '';
        [0.25, 0.5, 0.75, 1].forEach(function(p) {
            const y = topPad + chartH - Math.round(p * chartH);
            const v = Math.round(p * maxVal);
            guias += '<line x1="14" y1="' + y + '" x2="' + totalW + '" y2="' + y + '" stroke="' + colGuiaLine + '" stroke-width="1"/>';
            guias += '<text x="10" y="' + (y + 4) + '" text-anchor="end" font-size="9" fill="' + colGuiaTxt + '">' + v + '</text>';
        });

        container.innerHTML =
            '<div style="margin-bottom:10px;display:flex;gap:16px;flex-wrap:wrap;align-items:center;">' +
            '<span style="font-size:0.8em;display:flex;align-items:center;gap:5px;"><span style="width:12px;height:12px;background:#22c55e;border-radius:2px;display:inline-block;"></span> Leve</span>' +
            '<span style="font-size:0.8em;display:flex;align-items:center;gap:5px;"><span style="width:12px;height:12px;background:#eab308;border-radius:2px;display:inline-block;"></span> Grave</span>' +
            '<span style="font-size:0.8em;display:flex;align-items:center;gap:5px;"><span style="width:12px;height:12px;background:#ef4444;border-radius:2px;display:inline-block;"></span> Muy Grave</span>' +
            '<span style="font-size:0.8em;display:flex;align-items:center;gap:5px;"><span style="width:12px;height:12px;background:#7c3aed;border-radius:50%;display:inline-block;"></span> Estudiantes afectados</span>' +
            '</div>' +
            '<svg width="100%" viewBox="0 0 ' + totalW + ' ' + (topPad + chartH + labelH + 14) + '" style="overflow:visible;">' +
            guias + svgBars + '</svg>';
    }

    // ── Tabla detallada ──
    if (!tbody) return;
    if (datos.every(function(d) { return d.total === 0; })) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#9ca3af;">No hay incidencias registradas para el período seleccionado.</td></tr>';
        return;
    }

    const maxIndice = 100; // indice ya está normalizado a 0-100%

    tbody.innerHTML = datos.map(function(d, i) {
        if (d.total === 0 && d.afectados === 0) {
            return '<tr style="opacity:0.4;">' +
                '<td style="padding:8px 14px;font-weight:600;">' + d.curso + '</td>' +
                '<td style="padding:8px 14px;text-align:center;">—</td>' +
                '<td style="padding:8px 14px;text-align:center;">—</td>' +
                '<td style="padding:8px 14px;text-align:center;">—</td>' +
                '<td style="padding:8px 14px;text-align:center;">0</td>' +
                '<td style="padding:8px 14px;text-align:center;">0</td>' +
                '<td style="padding:8px 14px;text-align:center;">—</td></tr>';
        }

        // Barra de progreso para índice de riesgo
        const pct = d.indice; // ya es 0-100%
        const riesgoColor = pct >= 70 ? '#ef4444' : pct >= 40 ? '#eab308' : '#22c55e';
        const riesgoBarra =
            '<div style="display:flex;align-items:center;gap:6px;">' +
            '<div style="flex:1;background:#e5e7eb;border-radius:4px;height:8px;min-width:60px;">' +
            '<div style="width:' + pct + '%;background:' + riesgoColor + ';height:8px;border-radius:4px;"></div></div>' +
            '<span style="font-size:0.85em;font-weight:700;color:' + riesgoColor + ';min-width:36px;">' + pct + '%</span></div>';

        const bg = i % 2 === 0 ? 'white' : '#f9fafb';
        return '<tr style="background:' + bg + ';">' +
            '<td style="padding:10px 14px;font-weight:700;">' + d.curso + '</td>' +
            '<td style="padding:10px 14px;text-align:center;color:#15803d;font-weight:600;">' + (d.leves || '—') + '</td>' +
            '<td style="padding:10px 14px;text-align:center;color:#92400e;font-weight:600;">' + (d.graves || '—') + '</td>' +
            '<td style="padding:10px 14px;text-align:center;color:#b91c1c;font-weight:600;">' + (d.muyGraves || '—') + '</td>' +
            '<td style="padding:10px 14px;text-align:center;font-weight:700;">' + d.total + '</td>' +
            '<td style="padding:10px 14px;text-align:center;">' +
                (d.afectados > 0
                    ? '<span style="background:#ede9fe;color:#5b21b6;padding:3px 10px;border-radius:20px;font-weight:700;font-size:0.9em;">' + d.afectados + '</span>'
                    : '—') +
            '</td>' +
            '<td style="padding:10px 14px;">' + riesgoBarra + '</td></tr>';
    }).join('');
}

// ============================================================
// PANEL DE ACCIONES DE SEGUIMIENTO UGC
// ============================================================

function toggleAccionesSeguimiento() {
    const dropdown = document.getElementById('accionesDropdown');
    const chevron  = document.getElementById('accionesChevron');
    if (!dropdown) return;
    const abierto = dropdown.style.display !== 'none';
    if (abierto) {
        dropdown.style.display = 'none';
        dropdown.scrollTop = 0; // volver al inicio al cerrar
    } else {
        dropdown.style.display = 'block';
    }
    if (chevron) chevron.style.transform = abierto ? '' : 'rotate(180deg)';
}

function toggleOtrosInput(checkbox) {
    const textarea = document.getElementById('otrosTexto');
    if (!textarea) return;
    textarea.style.display = checkbox.checked ? 'block' : 'none';
    if (!checkbox.checked) textarea.value = '';
}

function aplicarAccionesSeguimiento() {
    const checks   = document.querySelectorAll('.accion-check:checked');
    const ugcField = document.getElementById('seguimientoUGC');
    if (!ugcField) return;

    const acciones = [];
    checks.forEach(function(chk) {
        if (chk.value === '__otros__') {
            const texto = (document.getElementById('otrosTexto') || {}).value || '';
            if (texto.trim()) acciones.push(texto.trim());
        } else {
            acciones.push(chk.value);
        }
    });

    if (acciones.length === 0) {
        alert('Selecciona al menos una acción.');
        return;
    }

    // Agregar al texto existente sin borrar lo que ya había
    const existente = ugcField.value.trim();
    const nuevas    = acciones.map(function(a, i) { return (i + 1) + '. ' + a; }).join('\n');
    ugcField.value  = existente ? existente + '\n' + nuevas : nuevas;

    // Cerrar el panel, volver al inicio y limpiar checks
    const dropdown = document.getElementById('accionesDropdown');
    if (dropdown) dropdown.scrollTop = 0;
    toggleAccionesSeguimiento();
    document.querySelectorAll('.accion-check').forEach(function(c) { c.checked = false; });
    const otrosTexto = document.getElementById('otrosTexto');
    if (otrosTexto) { otrosTexto.style.display = 'none'; otrosTexto.value = ''; }
}
