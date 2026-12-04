const canvas = document.getElementById('motor-canvas');
const ctx = canvas.getContext('2d');

let width, height;
function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// Parámetros físicos controlados por las barras
let simTemp = 68.4;
let simVib = 2.15;
let simHum = 42.0;

// Referencias DOM
const sliderTemp = document.getElementById('slider-temp');
const sliderVib = document.getElementById('slider-vib');
const sliderHum = document.getElementById('slider-hum');
const valTemp = document.getElementById('val-temp');
const valVib = document.getElementById('val-vib');
const valHum = document.getElementById('val-hum');
const statusBanner = document.getElementById('status-banner');

function updateDiagnosticBanner() {
    if (simTemp >= 95 || simVib >= 7.1 || simHum >= 85) {
        statusBanner.textContent = "ALERTA CRÍTICA: RIESGO DE FALLO";
        statusBanner.style.borderColor = "#ff3b3b";
        statusBanner.style.color = "#ff3b3b";
        statusBanner.style.background = "rgba(255, 59, 59, 0.15)";
    } else if (simTemp >= 78 || simVib >= 4.5 || simHum >= 70) {
        statusBanner.textContent = "PRECAUCIÓN: PARÁMETROS ELEVADOS";
        statusBanner.style.borderColor = "#ff9d00";
        statusBanner.style.color = "#ff9d00";
        statusBanner.style.background = "rgba(255, 157, 0, 0.15)";
    } else {
        statusBanner.textContent = "ESTADO: OPERACIÓN NOMINAL";
        statusBanner.style.borderColor = "#2ee59d";
        statusBanner.style.color = "#2ee59d";
        statusBanner.style.background = "rgba(46, 229, 157, 0.08)";
    }
}

sliderTemp.addEventListener('input', (e) => {
    simTemp = parseFloat(e.target.value);
    valTemp.textContent = simTemp.toFixed(1) + " °C";
    valTemp.style.color = simTemp >= 95 ? "#ff3b3b" : (simTemp >= 78 ? "#ff9d00" : "#38e8ff");
    updateDiagnosticBanner();
});

sliderVib.addEventListener('input', (e) => {
    simVib = parseFloat(e.target.value);
    valVib.textContent = simVib.toFixed(2) + " mm/s";
    valVib.style.color = simVib >= 7.1 ? "#ff3b3b" : (simVib >= 4.5 ? "#ff9d00" : "#38e8ff");
    updateDiagnosticBanner();
});

sliderHum.addEventListener('input', (e) => {
    simHum = parseFloat(e.target.value);
    valHum.textContent = simHum.toFixed(1) + " %RH";
    valHum.style.color = simHum >= 85 ? "#ff3b3b" : (simHum >= 70 ? "#ff9d00" : "#38e8ff");
    updateDiagnosticBanner();
});

// Estado de cámara y simulación
let rotX = 0.35;
let rotY = -0.65;
let zoom = 1.05;
let isDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;

let shaftAngle = 0;
let isSpinning = true;
let solidMode = true;
let time = 0;

// Sistemas de partículas para efectos físicos (Vapor por calor y gotas por humedad)
const heatParticles = [];
const moistureParticles = [];

for (let i = 0; i < 65; i++) {
    moistureParticles.push({
        x: (Math.random() - 0.5) * 4.2,
        y: (Math.random() - 0.5) * 2.8,
        z: (Math.random() - 0.5) * 3.0,
        speedY: 0.004 + Math.random() * 0.008,
        size: 1.5 + Math.random() * 2
    });
}

// Controles de ratón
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

// Botones HUD
document.getElementById('btn-wireframe').addEventListener('click', () => {
    solidMode = !solidMode;
});

document.getElementById('btn-toggle-spin').addEventListener('click', () => {
    isSpinning = !isSpinning;
    document.getElementById('rpm-display').textContent = isSpinning ? "1,750 RPM" : "0 RPM (DETENIDO)";
    document.getElementById('rpm-display').style.color = isSpinning ? "#2ee59d" : "#ff9d00";
});

document.getElementById('btn-reset-params').addEventListener('click', () => {
    simTemp = 68.4; simVib = 2.15; simHum = 42.0;
    sliderTemp.value = simTemp; sliderVib.value = simVib; sliderHum.value = simHum;
    valTemp.textContent = "68.4 °C"; valTemp.style.color = "#38e8ff";
    valVib.textContent = "2.15 mm/s"; valVib.style.color = "#38e8ff";
    valHum.textContent = "42.0 %RH"; valHum.style.color = "#38e8ff";
    rotX = 0.35; rotY = -0.65; zoom = 1.05;
    updateDiagnosticBanner();
});

// Calcular color dinámico del motor según Temperatura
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
        stroke: `rgba(${strokeR}, ${strokeG}, ${strokeB}, 0.7)`
    };
}

// Proyección 3D -> 2D con desplazamiento por vibración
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

// Bucle de renderizado principal
function render() {
    ctx.clearRect(0, 0, width, height);
    time += 0.05;

    if (isSpinning) {
        shaftAngle += 0.18;
    }

    // Cálculo físico de vibración proporcional al slider (0 a 10 mm/s)
    const vibAmp = isSpinning ? (simVib * 0.011) : (simVib * 0.002);
    const vibFreq = 18 + simVib * 3;
    const vibY = Math.sin(time * vibFreq) * vibAmp;
    const vibX = Math.cos(time * vibFreq * 1.3) * (vibAmp * 0.5);

    // Colores dinámicos según temperatura
    const thermal = getThermalColors(simTemp);

    drawFloorGrid();

    // Efecto visual de Ondas de Vibración alrededor del eje si simVib > 1.5
    if (simVib > 1.5 && isSpinning) {
        const waveCenter = project(1.8, 0, 0, vibX, vibY);
        const waveRadius = ((time * (15 + simVib * 4)) % 65) + 15;
        const waveAlpha = Math.max(0, (1 - waveRadius / 80) * (simVib / 10) * 0.85);
        ctx.beginPath();
        ctx.arc(waveCenter.x, waveCenter.y, waveRadius * zoom, 0, Math.PI * 2);
        ctx.strokeStyle = simVib >= 7.1 ? `rgba(255, 59, 59, ${waveAlpha})` : `rgba(46, 229, 157, ${waveAlpha})`;
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    let renderQueue = [];

    // 1. Base de anclaje inferior
    renderQueue.push(...buildBox(-1.1, 1.1, 1.15, 1.45, -1.1, 1.1, '#1b6d80', 'rgba(8, 22, 38, 0.92)', vibX * 0.2, vibY * 0.2));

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

    // 5. Caja superior de conexiones (ESP32 + DHT22)
    const humGlow = simHum > 70 ? '#38e8ff' : '#1b6d80';
    const humFill = `rgba(12, ${Math.round(32 + simHum * 0.6)}, ${Math.round(54 + simHum * 0.9)}, 0.95)`;
    renderQueue.push(...buildBox(-0.45, 0.45, -1.55, -1.05, -0.45, 0.45, humGlow, humFill, vibX, vibY));

    // 6. Eje del rotor giratorio
    renderQueue.push(...buildCylinder(-2.2, 2.4, 0.24, 14, '#8cb3c9', 'rgba(40, 75, 105, 0.95)', vibX * 1.3, vibY * 1.3, shaftAngle));

    // Paleta/Chaveta en el eje
    const keyY = Math.cos(shaftAngle) * 0.28;
    const keyZ = Math.sin(shaftAngle) * 0.28;
    renderQueue.push(drawPolygon(
        [[1.7, 0, 0], [2.3, 0, 0], [2.3, keyY * 1.5, keyZ * 1.5], [1.7, keyY * 1.5, keyZ * 1.5]],
        '#2ee59d', 'rgba(46, 229, 157, 0.85)', vibX * 1.3, vibY * 1.3, 2
    ));

    // Ordenar y dibujar el motor 3D
    renderQueue.sort((a, b) => b.z - a.z);
    renderQueue.forEach(item => item.draw());

    // 7. Efecto visual de HUMEDAD (Partículas de condensación)
    const activeMoistureCount = Math.floor((simHum / 100) * moistureParticles.length);
    for (let i = 0; i < activeMoistureCount; i++) {
        const mp = moistureParticles[i];
        mp.y += mp.speedY;
        if (mp.y > 1.5) mp.y = -1.5;

        const p = project(mp.x, mp.y, mp.z);
        ctx.beginPath();
        ctx.arc(p.x, p.y, mp.size * zoom, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56, 232, 255, ${0.25 + (simHum / 250)})`;
        ctx.fill();
    }

    // 8. Efecto visual de CALOR EXCESIVO (Vapor ascendente si simTemp > 75°C)
    if (simTemp > 75 && Math.random() < (simTemp - 70) / 60) {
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
        hp.x += Math.sin(time * 3 + i) * 0.008;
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

    // 9. Puntos de telemetría (Nodos de sensores sobre el modelo)
    const sensors = [
        { pos: [0, -1.62, 0], color: '#38e8ff', label: `DHT22 HUMEDAD (${simHum.toFixed(1)}%)` },
        { pos: [0.65, -0.95, 0.75], color: simTemp >= 95 ? '#ff3b3b' : '#ff9d00', label: `PT100 NÚCLEO (${simTemp.toFixed(1)}°C)` },
        { pos: [1.65, 0, 0], color: simVib >= 7.1 ? '#ff3b3b' : '#2ee59d', label: `MPU6050 EJE (${simVib.toFixed(2)} mm/s)` }
    ];

    sensors.forEach(s => {
        const p = project(s.pos[0], s.pos[1], s.pos[2], vibX, vibY);
        const pulse = 4 + Math.sin(time * 3) * 2;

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

render();