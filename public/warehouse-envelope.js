const ease = (from, to, value) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// The dock facade faces +X. Each wall bay uses local X along its face and +Z outdoors.
export function buildWarehouseEnvelope(THREE, world, box, material) {
  const height = 5.65;
  const halfLength = 9.7;
  const halfWidth = 6.25;
  const concrete = ['#b9b8ab', '#c4c2b4', '#c0bdaf'].map(color => material(color, { roughness: .98 }));
  const joint = material('#77796e');
  const coping = material('#4e635c', { metalness: .26 });
  const roofSkin = material('#b2bdb5', { roughness: .62, metalness: .15 });
  const seam = material('#899890', { metalness: .25 });
  const glazing = material('#688c8d', { roughness: .29, metalness: .32 });
  const roofLight = material('#b1d3cd', { roughness: .35, metalness: .18 });
  const doorSkin = material('#7e9890', { metalness: .18 });
  const graphite = material('#31483e');
  const copperTrim = material('#b9784c');
  const assemblies = [];
  const partsByMaterial = new Map();

  function assembly(animate) {
    const pivot = new THREE.Object3D();
    pivot.rotation.order = 'YXZ';
    assemblies.push({ pivot, animate });
    return pivot;
  }
  function part(owner, surface, x, y, z, w, h, d) {
    const local = new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z);
    if (!partsByMaterial.has(surface)) partsByMaterial.set(surface, []);
    partsByMaterial.get(surface).push({ owner, local });
  }
  function wall(x, z, yaw, start) {
    const pivot = assembly((node, progress) => {
      const rise = ease(start, start + .115, progress);
      node.scale.y = rise;
      node.rotation.x = (1 - rise) * 1.24;
      return rise > 0;
    });
    pivot.position.set(x, .065, z);
    pivot.rotation.y = yaw;
    return pivot;
  }
  function panel(bay, w, surface, windows = false) {
    // Narrow recessed joints read as separate tilt-up panels even at phone size.
    part(bay, joint, -w / 2, height / 2, -.016, .047, height - .04, .14);
    part(bay, surface, 0, height / 2, .008, w - .046, height, .18);
    part(bay, coping, 0, height, 0, w, .105, .25);
    part(bay, joint, 0, .56, .099, w - .052, .026, .013);
    part(bay, joint, 0, 3.28, .099, w - .052, .023, .013);
    if (windows) {
      part(bay, graphite, 0, 4.54, .113, w - .34, .72, .052);
      part(bay, glazing, 0, 4.55, .147, w - .47, .55, .024);
      part(bay, coping, 0, 4.55, .167, .043, .57, .024);
      part(bay, coping, 0, 4.16, .15, w - .29, .048, .15);
    }
  }

  const longBay = halfLength * 2 / 8;
  for (let i = 0; i < 8; i++) {
    const x = -halfLength + (i + .5) * longBay;
    panel(wall(x, -halfWidth, Math.PI, .56 + i * .006), longBay, concrete[i % 3]);
    panel(wall(x, halfWidth, 0, .65 + i * .007), longBay, concrete[(i + 1) % 3], i > 0 && i < 7);
  }
  const endBay = halfWidth * 2 / 5;
  for (let i = 0; i < 5; i++) {
    const z = -halfWidth + (i + .5) * endBay;
    panel(wall(-halfLength, z, -Math.PI / 2, .58 + i * .005), endBay, concrete[i % 3]);
  }

  const doorCenters = [-3.7, -.7, 2.3];
  const openingWidth = 1.91;
  const openingHeight = 3.03;
  const dockBays = [-halfWidth, -5.2, -2.2, .8, 3.8, halfWidth];
  for (let i = 0; i < dockBays.length - 1; i++) {
    const a = dockBays[i], b = dockBays[i + 1], w = b - a;
    const bay = wall(halfLength, (a + b) / 2, Math.PI / 2, .68 + i * .009);
    const surface = concrete[(i + 2) % 3];
    if (i === 0 || i === 4) {
      panel(bay, w, surface);
      if (i === 4) {
        part(bay, graphite, 0, 1.02, .12, .92, 2, .1);
        part(bay, doorSkin, 0, .99, .182, .78, 1.84, .046);
        part(bay, glazing, 0, 1.52, .212, .43, .52, .045);
        part(bay, coping, 0, 2.2, .28, 1.18, .105, .58);
      }
      continue;
    }
    const jambWidth = (w - openingWidth) / 2;
    for (const side of [-1, 1]) {
      part(bay, surface, side * (w - jambWidth) / 2, height / 2, 0, jambWidth - .028, height, .19);
      part(bay, graphite, side * (openingWidth / 2 + .028), openingHeight / 2, .124, .122, openingHeight, .25);
      part(bay, graphite, side * (openingWidth / 2 + .13), .27, .2, .19, .46, .28);
      part(bay, copperTrim, side * (openingWidth / 2 + .13), .39, .347, .15, .07, .024);
    }
    part(bay, surface, 0, (openingHeight + height) / 2, 0, openingWidth + .004, height - openingHeight, .19);
    part(bay, graphite, 0, openingHeight + .035, .135, openingWidth + .19, .19, .27);
    part(bay, coping, 0, height, 0, w, .105, .25);
    // A warm lamp above each portal gives the loading side a distinct rhythm.
    part(bay, graphite, 0, openingHeight + .42, .14, .49, .13, .13);
    part(bay, copperTrim, 0, openingHeight + .41, .22, .36, .06, .041);
  }

  // Each rigid door section travels from the overhead track, around the header,
  // and down the jambs. The same track runs backwards when the visitor scrolls up.
  const segmentHeight = openingHeight / 6;
  const radius = .43;
  const bendLength = radius * Math.PI / 2;
  doorCenters.forEach((z, dock) => {
    for (let i = 0; i < 6; i++) {
      const doorPanel = assembly((node, progress) => {
        const fitted = ease(.735 + dock * .014, .805 + dock * .014, progress);
        if (!fitted) return false;
        node.scale.z = fitted;
        const closed = ease(.81 + dock * .012, .95 + dock * .016, progress);
        const distance = openingHeight + bendLength + (5 - i + .5) * segmentHeight
          - closed * (openingHeight + bendLength);
        let x, y, angle;
        if (distance <= openingHeight) {
          x = 0; y = distance; angle = 0;
        } else if (distance < openingHeight + bendLength) {
          angle = (distance - openingHeight) / radius;
          x = -radius * (1 - Math.cos(angle)); y = openingHeight + radius * Math.sin(angle);
        } else {
          angle = Math.PI / 2;
          x = -radius - (distance - openingHeight - bendLength); y = openingHeight + radius;
        }
        node.position.set(halfLength + x, .068 + y, z);
        node.rotation.z = angle;
        return true;
      });
      part(doorPanel, doorSkin, 0, 0, 0, .094, segmentHeight, openingWidth - .045);
      part(doorPanel, coping, .051, -segmentHeight / 2 + .016, 0, .018, .027, openingWidth - .06);
      if (i === 1) {
        for (const side of [-1, 1]) part(doorPanel, graphite, .055, 0, side * .43, .022, .19, .49);
      }
    }
  });

  // Low-slope roof modules carry their own seam, rooflights and mechanical curbs.
  const roofBays = 6;
  const roofWidth = (halfWidth * 2 - .2) / roofBays;
  for (let i = 0; i < roofBays; i++) {
    const z = -halfWidth + .1 + roofWidth * i;
    const roof = assembly((node, progress) => {
      const lay = ease(.72 + i * .017, .84 + i * .017, progress);
      node.position.y = height - .14 + (1 - lay) * .53;
      node.scale.z = lay;
      return lay > 0;
    });
    roof.position.set(0, 0, z);
    part(roof, roofSkin, 0, 0, roofWidth / 2, halfLength * 2 - .23, .135, roofWidth - .015);
    for (const x of [-8.25, -6.75, -5.25, -3.75, -2.25, -.75, .75, 2.25, 3.75, 5.25, 6.75, 8.25]) {
      part(roof, seam, x, .08, roofWidth / 2, .033, .056, roofWidth - .032);
    }
    if (i === 1 || i === 4) {
      for (const x of [-4.75, .8]) {
        part(roof, coping, x, .125, roofWidth / 2, 3.75, .15, .72);
        part(roof, roofLight, x, .223, roofWidth / 2, 3.61, .08, .58);
        part(roof, seam, x, .267, roofWidth / 2, .051, .027, .60);
      }
    }
    if (i === 2 || i === 3) {
      part(roof, coping, 6.45, .13, 1, 1.41, .19, 1.07);
      part(roof, seam, 6.45, .37, 1, 1.20, .31, .88);
      part(roof, roofSkin, 6.45, .54, 1, 1.28, .065, .96);
      for (const x of [6.08, 6.27, 6.46, 6.65, 6.84]) part(roof, graphite, x, .58, 1, .052, .018, .53);
    }
  }

  // Batch the moving parts by finish. This keeps the entire exterior to a handful
  // of draws even while every panel and door section has a different transform.
  const batches = [];
  for (const [surface, parts] of partsByMaterial) {
    const mesh = new THREE.InstancedMesh(box, surface, parts.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    world.add(mesh);
    batches.push({ mesh, parts });
  }
  const transform = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  return function setEnvelopeProgress(progress) {
    for (const { pivot, animate } of assemblies) {
      pivot.visible = animate(pivot, progress);
      if (pivot.visible) pivot.updateMatrix();
    }
    for (const { mesh, parts } of batches) {
      mesh.visible = progress > .56;
      if (!mesh.visible) continue;
      parts.forEach(({ owner, local }, i) => {
        mesh.setMatrixAt(i, owner.visible ? transform.multiplyMatrices(owner.matrix, local) : hidden);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
