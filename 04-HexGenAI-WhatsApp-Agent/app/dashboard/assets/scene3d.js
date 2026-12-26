(function () {
  let reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stopFn = null;

  function initFallbackCanvas(canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let t = 0;
    let mx = 0, my = 0;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, rect.width * dpr);
      canvas.height = Math.max(1, rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    function onMove(e) {
      const rect = canvas.getBoundingClientRect();
      mx = ((e.clientX - rect.left) / rect.width - 0.5) * 18;
      my = ((e.clientY - rect.top) / rect.height - 0.5) * 18;
    }
    window.addEventListener("mousemove", onMove, { passive: true });

    const particles = Array.from({ length: 42 }, (_, i) => ({
      angle: (i / 42) * Math.PI * 2,
      radius: 75 + Math.random() * 80,
      speed: 0.003 + Math.random() * 0.004,
      size: 1.2 + Math.random() * 2,
      gold: i % 3 !== 0
    }));

    function draw() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2 + mx * 0.35;
      const cy = h / 2 + my * 0.35;
      const r = Math.min(w, h) * 0.22;

      const glow = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 2.2);
      glow.addColorStop(0, "rgba(232,213,165,0.45)");
      glow.addColorStop(0.4, "rgba(212,175,103,0.16)");
      glow.addColorStop(0.7, "rgba(76,159,255,0.08)");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Orbit rings
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate(t * (0.25 + i * 0.14) * (i % 2 ? -1 : 1) + i * 1.1);
        ctx.scale(1, 0.34 + i * 0.12);
        ctx.strokeStyle = i === 1 ? "rgba(76,159,255,0.55)" : "rgba(232,213,165,0.72)";
        ctx.lineWidth = i === 0 ? 2.4 : 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.45 + i * 0.26), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // Golden Core
      const coreGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.08, 0, 0, r);
      coreGrad.addColorStop(0, "#FFF4CE");
      coreGrad.addColorStop(0.45, "#D4AF67");
      coreGrad.addColorStop(1, "#6E4F1B");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      particles.forEach((p) => {
        const a = p.angle + t * p.speed * 60;
        const px = cx + Math.cos(a) * p.radius;
        const py = cy + Math.sin(a) * p.radius * 0.55;
        ctx.fillStyle = p.gold ? "rgba(232,213,165,0.75)" : "rgba(76,159,255,0.7)";
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!reducedMotion) {
        t += 0.014;
        raf = requestAnimationFrame(draw);
      }
    }
    draw();
    stopFn = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
    };
  }

  function initThreeScene(canvas) {
    if (!window.THREE) {
      initFallbackCanvas(canvas);
      return;
    }
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch (e) {
      initFallbackCanvas(canvas);
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.1, 6.2);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    // Cinematic lighting rig (champagne gold key + electric blue rim + subtle WhatsApp bounce)
    const ambient = new THREE.AmbientLight(0x9fb5d9, 0.55);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffe9b5, 2.8);
    keyLight.position.set(4.5, 5, 5);
    scene.add(keyLight);

    const blueRim = new THREE.PointLight(0x4c9fff, 2.4, 18);
    blueRim.position.set(-4.5, 1.5, 2.5);
    scene.add(blueRim);

    const goldBack = new THREE.PointLight(0xd4af67, 2.0, 14);
    goldBack.position.set(2.5, -3.5, -2.5);
    scene.add(goldBack);

    const waBounce = new THREE.PointLight(0x25d366, 0.9, 12);
    waBounce.position.set(-2.5, -3.2, 2.2);
    scene.add(waBounce);

    const root = new THREE.Group();
    scene.add(root);

    // Metallic champagne gold material
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd9b56c,
      metalness: 0.92,
      roughness: 0.18,
      emissive: 0x3b2809,
      emissiveIntensity: 0.45
    });

    const champagneMat = new THREE.MeshStandardMaterial({
      color: 0xead8a8,
      metalness: 0.88,
      roughness: 0.22,
      emissive: 0x261a06,
      emissiveIntensity: 0.35
    });

    // Inner glowing AI core
    const innerGeo = new THREE.IcosahedronGeometry(0.92, 1);
    const innerCore = new THREE.Mesh(innerGeo, goldMat);
    root.add(innerCore);

    // Holographic electric blue geodesic cage
    const wireGeo = new THREE.IcosahedronGeometry(1.18, 2);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x4c9fff,
      wireframe: true,
      transparent: true,
      opacity: 0.24
    });
    const wireCage = new THREE.Mesh(wireGeo, wireMat);
    root.add(wireCage);

    // Inner bright heart sphere
    const heartGeo = new THREE.SphereGeometry(0.56, 32, 32);
    const heartMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c2,
      emissive: 0xd4af67,
      emissiveIntensity: 1.4,
      metalness: 0.4,
      roughness: 0.25
    });
    const heart = new THREE.Mesh(heartGeo, heartMat);
    root.add(heart);

    // Floating machined metallic rings
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.045, 24, 128), goldMat);
    ring1.rotation.x = Math.PI * 0.36;
    ring1.rotation.y = Math.PI * 0.12;
    root.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.96, 0.022, 16, 128), champagneMat);
    ring2.rotation.x = -Math.PI * 0.28;
    ring2.rotation.y = Math.PI * 0.42;
    root.add(ring2);

    const ring3 = new THREE.Mesh(
      new THREE.TorusGeometry(2.26, 0.014, 12, 128),
      new THREE.MeshBasicMaterial({ color: 0x4c9fff, transparent: true, opacity: 0.48 })
    );
    ring3.rotation.x = Math.PI * 0.48;
    ring3.rotation.z = Math.PI * 0.16;
    root.add(ring3);

    // Orbiting signal nodes (WhatsApp green + Electric blue + Champagne gold)
    const nodesGroup = new THREE.Group();
    const nodeSpecs = [
      { r: 1.62, color: 0x25d366, size: 0.085, angle: 0.4 },
      { r: 1.96, color: 0x4c9fff, size: 0.075, angle: 2.2 },
      { r: 2.26, color: 0xe8d5a5, size: 0.07, angle: 4.1 },
      { r: 1.62, color: 0x4c9fff, size: 0.06, angle: 3.5 }
    ];
    const nodeMeshes = nodeSpecs.map((spec) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(spec.size, 18, 18),
        new THREE.MeshBasicMaterial({ color: spec.color })
      );
      m.userData = spec;
      nodesGroup.add(m);
      return m;
    });
    root.add(nodesGroup);

    // Gold & blue particle field
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cGold = new THREE.Color(0xe8d5a5);
    const cBlue = new THREE.Color(0x4c9fff);
    const cWa = new THREE.Color(0x25d366);
    for (let i = 0; i < count; i++) {
      const radius = 2.0 + Math.random() * 2.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.72;
      positions[i * 3 + 2] = radius * Math.cos(phi);
      const col = i % 10 === 0 ? cWa : (i % 3 === 0 ? cBlue : cGold);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.045,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    function resize() {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = Math.max(1, parent.clientWidth);
      const h = Math.max(1, parent.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    resize();
    window.addEventListener("resize", resize);

    let targetX = 0, targetY = 0;
    function onPointerMove(e) {
      targetX = (e.clientX / window.innerWidth - 0.5) * 0.65;
      targetY = (e.clientY / window.innerHeight - 0.5) * 0.45;
    }
    window.addEventListener("mousemove", onPointerMove, { passive: true });

    let raf = 0;
    let clock = 0;
    function animate() {
      if (!document.hidden) {
        if (!reducedMotion) {
          clock += 0.008;
          innerCore.rotation.y += 0.0045;
          innerCore.rotation.x += 0.0022;
          wireCage.rotation.y -= 0.003;
          wireCage.rotation.z += 0.0018;
          ring1.rotation.z += 0.004;
          ring2.rotation.x += 0.003;
          ring2.rotation.z -= 0.0025;
          ring3.rotation.y += 0.0022;
          particles.rotation.y += 0.0009;
          const pulse = 1 + Math.sin(clock * 2.2) * 0.045;
          heart.scale.set(pulse, pulse, pulse);
          nodeMeshes.forEach((m, idx) => {
            const s = m.userData;
            const a = s.angle + clock * (1.2 + idx * 0.25);
            m.position.set(
              Math.cos(a) * s.r,
              Math.sin(a * 0.8 + idx) * (s.r * 0.45),
              Math.sin(a) * s.r * 0.65
            );
          });
        }
        root.rotation.y += (targetX - root.rotation.y) * 0.05;
        root.rotation.x += (targetY - root.rotation.x) * 0.05;
        renderer.render(scene, camera);
      }
      if (!reducedMotion) raf = requestAnimationFrame(animate);
    }
    animate();

    stopFn = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onPointerMove);
      renderer.dispose();
    };
  }

  window.HexGen3D = {
    start(canvasId) {
      if (stopFn) stopFn();
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      initThreeScene(canvas);
    },
    setReducedMotion(val) {
      reducedMotion = !!val;
      this.start("aiCoreCanvas");
    }
  };
})();
