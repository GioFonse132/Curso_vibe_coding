const canvas = document.getElementById('motor-canvas');
const ctx = canvas.getContext('2d');

let width, height;
function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// =========================================================================
// VARIABLES DE ESTADO FÍSICO DEL MOTOR
// =========================================================================
let targetRPM = 1750;       // RPM solicitadas por el usuario
let currentRPM = 1750;      // RPM reales afectadas por inercia rotacional (I * alpha = tau)
let simTemp = 68.4;         // Temperatura actual (°C)
let simVib = 2.15;          // Vibración RMS actual (mm/s)
let extraVibOffset = 0.8;   // Desbalanceo o desgaste mecánico inducido por el usuario
let powerOn = true;         // Estado de alimentación eléctrica

// Referencias DOM
const sliderRpm = document.getElementById('slider-rpm');
const sliderTemp = document.getElementById('slider-temp');
const sliderVib = document.getElementById('slider-vib');

const valRpm = document.getElementById('val-rpm');
const valTemp = document.getElementById('val-temp');
const valVib = document.getElementById('val-vib');

const realRpmDisplay = document.getElementById('real-rpm-display');
const omegaDisplay = document.getElementById('omega-display');
const coolingDisplay = document.getElementById('cooling-display');
const statusBanner = document.getElementById('status-banner');

// Actualización de alertas según límites físicos
function updateDiagnosticBanner() {
    if (simTemp >= 95 || simVib >= 7.1 || currentRPM >= 3300) {
        statusBanner.textContent = "ALERTA CRÍTICA: ESTRÉS MECÁNICO / TÉRMICO";
        statusBanner.style.borderColor = "#ff3b3b";
        statusBanner.style.color = "#ff3b3b";
        statusBanner.style.background = "rgba(255, 59, 59, 0.15)";
    } else if (simTemp >= 78 || simVib >= 4.5 || currentRPM >= 2750) {
        statusBanner.textContent = "PRECAUCIÓN: RÉGIMEN ELEVADO";
        statusBanner.style.borderColor = "#ff9d00";
        statusBanner.style.color = "#ff9d00";
        statusBanner.style.background = "rgba(255, 157, 0, 0.15)";
    } else if (currentRPM < 50 && !powerOn) {
        statusBanner.textContent = "MOTOR DETENIDO // ENFRIAMIENTO PASIVO";
        statusBanner.style.borderColor = "#8cb3c9";
        statusBanner.style.color = "#8cb3c9";
        statusBanner.style.background = "rgba(140, 179, 201, 0.1)";
    } else {
        statusBanner.textContent = "ESTADO: OPERACIÓN NOMINAL";
        statusBanner.style.borderColor = "#2ee59d";
        statusBanner.style.color = "#2ee59d";
        statusBanner.style.background = "rgba(46, 229, 157, 0.08)";
    }
}

// =========================================================================
// CONTROLES DE BARRAS (INTERACCIÓN FÍSICA)
// =========================================================================
sliderRpm.addEventListener('input', (e) => {
    targetRPM = parseFloat(e.target.value);
    if (targetRPM > 0 && !powerOn) {
        powerOn = true;
    }
    valRpm.textContent = Math.round(targetRPM).toLocaleString() + " RPM";
    valRpm.style.color = targetRPM >= 3300 ? "#ff3b3b" : (targetRPM >= 2750 ? "#ff9d00" : "#38e8ff");
});

sliderTemp.addEventListener('input', (e) => {
    simTemp = parseFloat(e.target.value);
    valTemp.textContent = simTemp.toFixed(1) + " °C";
});

sliderVib.addEventListener('input', (e) => {
    const requestedVib = parseFloat(e.target.value);
    // Calcula cuánto desbalanceo adicional está introduciendo el usuario sobre la vibración centrífuga natural
    const centrifugalBase = Math.pow(currentRPM / 1750, 2) * 1.35;
    extraVibOffset = Math.max(0, requestedVib - centrifugalBase);
    simVib = requestedVib;
    valVib.textContent = simVib.toFixed(2) + " mm/s";
});

// =========================================================================
// CÁMARA 3D Y CONTROLES DE RATÓN
// =========================================================================
let rotX = 0.35;
let rotY = -0.65;
let zoom = 1.05;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;

let shaftAngle = 0;
let solidMode = true;
let lastFrameTime = performance.now();

const heatParticles = [];

canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
});

window.addEventListener('mouseup', () => isDragging = false);

window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    rotY += dx * 0.008;
    rotX += dy * 0.008;
    rotX = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, rotX));
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
});

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom += e.deltaY * -0.001;
    zoom = Math.max(0.45, Math.min(2.2, zoom));
}, { passive: false });

document.getElementById('btn-wireframe').addEventListener('click', () => {
    solidMode = !solidMode;
});

document.getElementById('btn-toggle-spin').addEventListener('click', () => {
    powerOn = !powerOn;
    if (powerOn && targetRPM === 0) {
        targetRPM = 1750;
        sliderRpm.value = 1750;
        valRpm.textContent = "1,750 RPM";
    }
});

document.getElementById('btn-reset-params').addEventListener('click', () => {
    powerOn = true;
    targetRPM = 1750;
    currentRPM = 1750;
    simTemp = 68.4;
    extraVibOffset = 0.8;
    simVib = 2.15;

    sliderRpm.value = targetRPM;
    sliderTemp.value = simTemp;
    sliderVib.value = simVib;

    valRpm.textContent = "1,750 RPM";
    valRpm.style.color = "#38e8ff";
    rotX = 0.35;
    rotY = -0.65;
    zoom = 1.05;
    updateDiagnosticBanner();
});

// =========================================================================
// MOTOR DE FÍSICA ACOPLADA (Cinemática, Fuerza Centrífuga y Termodinámica)
// =========================================================================
function updatePhysics(dt) {
    // 1. Inercia Rotacional: el motor acelera o frena gradualmente (tau = I * alpha)
    const effectiveTarget = powerOn ? targetRPM : 0;
    // Si hay exceso de temperatura o vibración, hay mayor fricción mecánica y caen ligeramente las RPM
    const frictionPenalty = (simTemp > 90 ? (simTemp - 90) * 3.5 : 0) + (simVib > 6 ? (simVib - 6) * 25 : 0);
    const actualGoal = Math.max(0, effectiveTarget - frictionPenalty);

    const inertiaFactor = 1.8; // Constante de tiempo del rotor
    currentRPM += (actualGoal - currentRPM) * Math.min(1, dt * inertiaFactor);
    if (Math.abs(actualGoal - currentRPM) < 0.5) currentRPM = actualGoal;

    // 2. Cinemática Angular: omega = (2 * PI * RPM) / 60
    const omega = (2 * Math.PI * currentRPM) / 60;
    // Escalamos ligeramente el paso visual para que se distinga el giro y el efecto estroboscópico
    shaftAngle += omega * dt * 0.14;

    // 3. Fuerza Centrífuga (Fc = m * r * omega^2 -> proporcional a RPM^2)
    const normalizedSpeed = currentRPM / 1750;
    const centrifugalVib = Math.pow(normalizedSpeed, 2) * 1.35;
    const activeExtraVib = currentRPM > 5 ? extraVibOffset * Math.min(1, currentRPM / 500) : 0;
    simVib = Math.min(10, centrifugalVib + activeExtraVib);

    // 4. Termodinámica (Ley de Enfriamiento de Newton + Calor por fricción/corriente)
    // Temperatura ambiente = 24°C. A 1750 RPM nominales el equilibrio es ~68.4°C
    const ambientTemp = 24.0;
    const frictionHeat = Math.pow(normalizedSpeed, 1.6) * 44.4 + (simVib * 1.4);
    const equilibriumTemp = ambientTemp + frictionHeat;
    
    // Transferencia térmica gradual hacia la temperatura de equilibrio
    const thermalRate = 0.18; 
    simTemp += (equilibriumTemp - simTemp) * dt * thermalRate;
    simTemp = Math.max(20, Math.min(120, simTemp));

    // Actualizar interfaz con los valores físicos reales resultantes
    sliderTemp.value = simTemp;
    valTemp.textContent = simTemp.toFixed(1) + " °C";
    valTemp.style.color = simTemp >= 95 ? "#ff3b3b" : (simTemp >= 78 ? "#ff9d00" : "#38e8ff");

    sliderVib.value = simVib;
    valVib.textContent = simVib.toFixed(2) + " mm/s";
    valVib.style.color = simVib >= 7.1 ? "#ff3b3b" : (simVib >= 4.5 ? "#ff9d00" : "#38e8ff");

    realRpmDisplay.textContent = Math.round(currentRPM).toLocaleString() + " RPM";
    realRpmDisplay.style.color = currentRPM >= 3300 ? "#ff3b3b" : (currentRPM > 10 ? "#2ee59d" : "#8cb3c9");
    omegaDisplay.textContent = omega.toFixed(1) + " rad/s";

    if (Math.abs(equilibriumTemp - simTemp) < 1.2) {
        coolingDisplay.textContent = "EQUILIBRIO TÉRMICO";
        coolingDisplay.style.color = "#2ee59d";
    } else if (equilibriumTemp > simTemp) {
        coolingDisplay.textContent = "CALENTANDO (+)";
        coolingDisplay.style.color = "#ff9d00";
    } else {
        coolingDisplay.textContent = "DISIPANDO CALOR (-)";
        coolingDisplay.style.color = "#38e8ff";
    }

    updateDiagnosticBanner();
}

// =========================================================================
// RENDERIZADO 3D EN CANVAS
// =========================================================================
function getThermalColors(temp) {
    const t = Math.max(0, Math.min(1, (temp - 20) / 100));
    let r, g, b;

    if (t < 0.5) {
        const k = t * 2;
        r = Math.round(11 + k * 75);
        g = Math.round(35 + k * 25);
        b = Math.round(65 - k * 25);
    } else {
        const k = (t - 0.5) * 2;
        r = Math.round(86 + k * 135);
        g = Math.round(60 - k * 35);
        b = Math.round(40 - k * 25);
    }

    const strokeR = Math.round(56 + t * 199);
    const strokeG = Math.round(232 - t * 175);
    const strokeB = Math.round(255 - t * 205);

    return {
        fillBody: `rgba(${r}, ${g}, ${b}, 0.88)`,
        fillFins: `rgba(${Math.min(255, r + 20)}, ${Math.min(255, g + 15)}, ${Math.min(255, b + 15)}, 0.85)`,
        stroke: `rgba(${strokeR}, ${strokeG}, ${strokeB}, 0.72)`
    };
}

function project(x, y, z, vibX = 0, vibY = 0) {
    x += vibX;
    y += vibY;

    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    let x1 = x * cosY - z * sinY;
    let z1 = z * cosY + x * sinY;

    const cosX = Math.cos(rotX);
    const sinX = Math.sin(rotX);
    let y2 = y * cosX - z1 * sinX;
    let z2 = z1 * cosX + y * sinX;

    const fov = 550 * zoom;
    const distance = 6.5;
    const scale = fov / (distance + z2);

    return {
        x: width / 2 + x1 * scale,
        y: height / 2 + y2 * scale,
        z: z2,
        scale: scale
    };
}

function drawPolygon(points3D, strokeColor, fillColor, vibX = 0, vibY = 0, lineWidth = 1) {
    const projected = points3D.map(p => project(p[0], p[1], p[2], vibX, vibY));
    const avgZ = projected.reduce((acc, p) => acc + p.z, 0) / projected.length;

    return {
        z: avgZ,
        draw: () => {
            ctx.beginPath();
            ctx.moveTo(projected[0].x, projected[0].y);
            for (let i = 1; i < projected.length; i++) {
                ctx.lineTo(projected[i].x, projected[i].y);
            }
            ctx.closePath();

            if (solidMode && fillColor) {
                ctx.fillStyle = fillColor;
                ctx.fill();
            }
            if (strokeColor) {
                ctx.strokeStyle = strokeColor;
                ctx.lineWidth = lineWidth;
                ctx.stroke();
            }
        }
    };
}

function buildCylinder(xStart, xEnd, radius, segments, stroke, fill, vibX = 0, vibY = 0, angleOffset = 0) {
    const faces = [];
    const frontRing = [];
    const backRing = [];

    for (let i = 0; i < segments; i++) {
        const a1 = (i / segments) * Math.PI * 2 + angleOffset;
        const a2 = ((i + 1) / segments) * Math.PI * 2 + angleOffset;

        const y1 = Math.cos(a1) * radius;
        const z1 = Math.sin(a1) * radius;
        const y2 = Math.cos(a2) * radius;
        const z2 = Math.sin(a2) * radius;

        frontRing.push([xEnd, y1, z1]);
        backRing.push([xStart, y1, z1]);

        faces.push(drawPolygon(
            [[xStart, y1, z1], [xEnd, y1, z1], [xEnd, y2, z2], [xStart, y2, z2]],
            stroke, fill, vibX, vibY
        ));
    }

    faces.push(drawPolygon(frontRing, stroke, fill, vibX, vibY));
    faces.push(drawPolygon(backRing, stroke, fill, vibX, vibY));
    return faces;
}

function buildBox(x1, x2, y1, y2, z1, z2, stroke, fill, vibX = 0, vibY = 0) {
    return [
        drawPolygon([[x1, y1, z1], [x2, y1, z1], [x2, y2, z1], [x1, y2, z1]], stroke, fill, vibX, vibY),
        drawPolygon([[x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2]], stroke, fill, vibX, vibY),
        drawPolygon([[x1, y1, z1], [x1, y1, z2], [x1, y2, z2], [x1, y2, z1]], stroke, fill, vibX, vibY),
        drawPolygon([[x2, y1, z1], [x2, y1, z2], [x2, y2, z2], [x2, y2, z1]], stroke, fill, vibX, vibY),
        drawPolygon([[x1, y1, z1], [x2, y1, z1], [x2, y1, z2], [x1, y1, z2]], stroke, fill, vibX, vibY),
        drawPolygon([[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]], stroke, fill, vibX, vibY)
    ];
}

function drawFloorGrid() {
    const gridSize = 4.5;
    const step = 0.75;
    const yFloor = 1.65;
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.12)';
    ctx.lineWidth = 1;

    for (let i = -gridSize; i <= gridSize; i += step) {
        const p1 = project(i, yFloor, -gridSize);
        const p2 = project(i, yFloor, gridSize);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();

        const p3 = project(-gridSize, yFloor, i);
        const p4 = project(gridSize, yFloor, i);
        ctx.beginPath(); ctx.moveTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.stroke();
    }
}

let elapsed = 0;

function render(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    elapsed += dt;

    updatePhysics(dt);

    ctx.clearRect(0, 0, width, height);

    // Desplazamiento físico por vibración sincronizado con la fase del rotor
    const vibAmp = simVib * 0.012;
    const vibY = Math.sin(shaftAngle * 2.5) * vibAmp;
    const vibX = Math.cos(shaftAngle * 2.5) * (vibAmp * 0.45);

    const thermal = getThermalColors(simTemp);

    drawFloorGrid();

    // Ondas de vibración mecánica alrededor del eje
    if (simVib > 1.2 && currentRPM > 50) {
        const waveCenter = project(1.8, 0, 0, vibX, vibY);
        const waveSpeed = 20 + (currentRPM / 60);
        const waveRadius = ((elapsed * waveSpeed) % 65) + 15;
        const waveAlpha = Math.max(0, (1 - waveRadius / 80) * (simVib / 10) * 0.9);
        ctx.beginPath();
        ctx.arc(waveCenter.x, waveCenter.y, waveRadius * zoom, 0, Math.PI * 2);
        ctx.strokeStyle = simVib >= 7.1 ? `rgba(255, 59, 59, ${waveAlpha})` : `rgba(46, 229, 157, ${waveAlpha})`;
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    let renderQueue = [];

    // 1. Base de anclaje inferior
    renderQueue.push(...buildBox(-1.1, 1.1, 1.15, 1.45, -1.1, 1.1, '#1b6d80', 'rgba(8, 22, 38, 0.92)', vibX * 0.15, vibY * 0.15));

    // 2. Carcasa principal (Estator)
    renderQueue.push(...buildCylinder(-1.3, 1.3, 1.05, 24, thermal.stroke, thermal.fillBody, vibX, vibY));

    // 3. Aletas de enfriamiento radiales
    const finCount = 16;
    for (let i = 0; i < finCount; i++) {
        const ang = (i / finCount) * Math.PI * 2;
        const fy1 = Math.cos(ang) * 1.05;
        const fz1 = Math.sin(ang) * 1.05;
        const fy2 = Math.cos(ang) * 1.22;
        const fz2 = Math.sin(ang) * 1.22;

        renderQueue.push(drawPolygon(
            [[-1.1, fy1, fz1], [1.1, fy1, fz1], [1.1, fy2, fz2], [-1.1, fy2, fz2]],
            thermal.stroke, thermal.fillFins, vibX, vibY
        ));
    }

    // 4. Tapas frontal y trasera
    renderQueue.push(...buildCylinder(1.3, 1.6, 1.08, 24, '#38e8ff', 'rgba(14, 36, 60, 0.92)', vibX, vibY));
    renderQueue.push(...buildCylinder(-1.6, -1.3, 1.08, 24, '#38e8ff', 'rgba(14, 36, 60, 0.92)', vibX, vibY));

    // 5. Caja superior de control (ESP32 + Tacómetro Hall)
    renderQueue.push(...buildBox(-0.45, 0.45, -1.55, -1.05, -0.45, 0.45, '#38e8ff', 'rgba(12, 32, 54, 0.95)', vibX, vibY));

    // 6. Eje del rotor giratorio
    renderQueue.push(...buildCylinder(-2.2, 2.4, 0.24, 14, '#8cb3c9', 'rgba(40, 75, 105, 0.95)', vibX * 1.35, vibY * 1.35, shaftAngle));

    // Chaveta indicadora de giro en el eje
    const keyY = Math.cos(shaftAngle) * 0.28;
    const keyZ = Math.sin(shaftAngle) * 0.28;
    renderQueue.push(drawPolygon(
        [[1.7, 0, 0], [2.3, 0, 0], [2.3, keyY * 1.5, keyZ * 1.5], [1.7, keyY * 1.5, keyZ * 1.5]],
        '#2ee59d', 'rgba(46, 229, 157, 0.85)', vibX * 1.35, vibY * 1.35, 2
    ));

    renderQueue.sort((a, b) => b.z - a.z);
    renderQueue.forEach(item => item.draw());

    // 7. Partículas térmicas cuando la temperatura supera los 75°C
    if (simTemp > 75 && Math.random() < (simTemp - 70) / 55) {
        heatParticles.push({
            x: (Math.random() - 0.5) * 2.0,
            y: -1.1,
            z: (Math.random() - 0.5) * 1.4,
            life: 1.0,
            vy: -0.025 - Math.random() * 0.02
        });
    }

    for (let i = heatParticles.length - 1; i >= 0; i--) {
        const hp = heatParticles[i];
        hp.y += hp.vy;
        hp.x += Math.sin(elapsed * 4 + i) * 0.008;
        hp.life -= 0.018;

        if (hp.life <= 0) {
            heatParticles.splice(i, 1);
            continue;
        }

        const p = project(hp.x, hp.y, hp.z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (1 - hp.life) * 14 * zoom + 3, 0, Math.PI * 2);
        const heatColor = simTemp >= 95 ? `rgba(255, 70, 50, ${hp.life * 0.35})` : `rgba(255, 165, 0, ${hp.life * 0.3})`;
        ctx.fillStyle = heatColor;
        ctx.fill();
    }

    // 8. Nodos de sensores sobre el modelo 3D
    const sensors = [
        { pos: [0, -1.62, 0], color: '#38e8ff', label: `TACÓMETRO HALL (${Math.round(currentRPM)} RPM)` },
        { pos: [0.65, -0.95, 0.75], color: simTemp >= 95 ? '#ff3b3b' : '#ff9d00', label: `PT100 NÚCLEO (${simTemp.toFixed(1)}°C)` },
        { pos: [1.65, 0, 0], color: simVib >= 7.1 ? '#ff3b3b' : '#2ee59d', label: `MPU6050 EJE (${simVib.toFixed(2)} mm/s)` }
    ];

    sensors.forEach(s => {
        const p = project(s.pos[0], s.pos[1], s.pos[2], vibX, vibY);
        const pulse = 4 + Math.sin(elapsed * 5) * 2;

        ctx.beginPath();
        ctx.arc(p.x, p.y, pulse + 5, 0, Math.PI * 2);
        ctx.fillStyle = s.color + '33';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();

        ctx.font = '11px Consolas, monospace';
        ctx.fillStyle = s.color;
        ctx.fillText(s.label, p.x + 10, p.y + 4);
    });

    requestAnimationFrame(render);
}

requestAnimationFrame(render);