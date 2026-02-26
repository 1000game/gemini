import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as CANNON from 'cannon-es';

let scene, camera, renderer, world, clock, controls;
let playerModel, playerBody, mixer, walkAction, idleAction;
let joystickActive = false;
let joystickData = { x: 0, y: 0 };
let clouds = []; 
let monkeyMeshes = []; 

const config = {
    groundColor: localStorage.getItem('groundColor') || '#228b22',
    skyColor: localStorage.getItem('skyColor') || '#87ceeb',
    charColor: localStorage.getItem('charColor') || '#ffffff',
    monkeyColor: localStorage.getItem('monkeyColor') || '#ff4444'
};

init();

function init() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(config.skyColor);
    clock = new THREE.Clock();

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 5, 10);

    renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    // Physics
    world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
    const physMat = new CANNON.Material("physMat");
    const contactMat = new CANNON.ContactMaterial(physMat, physMat, { restitution: 0.5, friction: 0.01 });
    world.addContactMaterial(contactMat);

    // Call all setup functions
    addLights();
    createGround(physMat);
    createObstacles(physMat);
    loadMonkey(physMat); 
    createClouds();      
    createBuilding();
    loadCharacter(physMat);
    setupUI();
    animate();
}

function addLights() {
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(50, 50, 50);
    sun.castShadow = true;
    // Improve shadow quality
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    scene.add(sun);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
}

function createClouds() {
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 8; i++) {
        const cloud = new THREE.Group();
        for (let j = 0; j < 5; j++) {
            const part = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 8), cloudMat);
            part.position.set(j * 1.5, Math.random() * 2, Math.random() * 2);
            cloud.add(part);
        }
        cloud.position.set((Math.random() - 0.5) * 150, 25 + Math.random() * 10, (Math.random() - 0.5) * 150);
        clouds.push(cloud);
        scene.add(cloud);
    }
}

function loadMonkey(material) {
    const loader = new FBXLoader();
    loader.load('monkey.fbx', (fbx) => {
        for (let i = 0; i < 3; i++) {
            const monkey = fbx.clone();
            monkey.scale.set(0.01, 0.01, 0.01);
            monkey.traverse(child => {
                if (child.isMesh) {
                    child.castShadow = true;
                    child.material = new THREE.MeshStandardMaterial({ color: config.monkeyColor });
                }
            });
            scene.add(monkey);
            monkeyMeshes.push(monkey);

            const body = new CANNON.Body({
                mass: 2,
                shape: new CANNON.Box(new CANNON.Vec3(0.6, 0.6, 0.6)),
                position: new CANNON.Vec3((Math.random()-0.5)*20, 10, (Math.random()-0.5)*20),
                material: material
            });
            world.addBody(body);
            monkey.userData.physicsBody = body;
        }
    }, undefined, (err) => console.warn("monkey.fbx not found. Check filename case!"));
}

function createGround(material) {
    const geometry = new THREE.PlaneGeometry(500, 500, 50, 50);
    geometry.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({ color: config.groundColor, roughness: 0.8 });
    const ground = new THREE.Mesh(geometry, groundMat);
    ground.name = "Ground";
    ground.receiveShadow = true;
    scene.add(ground);

    const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), material: material });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);
}

function createObstacles(material) {
    const boxGeo = new THREE.BoxGeometry(2, 2, 2);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x8B4513 });
    for(let i = 0; i < 10; i++) {
        const mesh = new THREE.Mesh(boxGeo, boxMat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);
        const body = new CANNON.Body({
            mass: 5,
            shape: new CANNON.Box(new CANNON.Vec3(1, 1, 1)),
            position: new CANNON.Vec3((Math.random()-0.5)*50, 5, (Math.random()-0.5)*50),
            material: material
        });
        world.addBody(body);
        mesh.userData.physicsBody = body;
    }
}

function loadCharacter(material) {
    const loader = new FBXLoader();
    playerBody = new CANNON.Body({
        mass: 1, shape: new CANNON.Box(new CANNON.Vec3(0.4, 0.9, 0.4)),
        position: new CANNON.Vec3(0, 5, 0), fixedRotation: true, material: material
    });
    world.addBody(playerBody);

    loader.load('man.fbx', (fbx) => {
        playerModel = fbx;
        playerModel.scale.set(0.012, 0.012, 0.012);
        playerModel.traverse(child => {
            if (child.isMesh) {
                child.castShadow = true;
                child.material = new THREE.MeshStandardMaterial({ color: config.charColor, skinning: true });
            }
        });
        scene.add(playerModel);
        mixer = new THREE.AnimationMixer(playerModel);
        if (fbx.animations.length > 0) {
            idleAction = mixer.clipAction(fbx.animations[0]); 
            walkAction = mixer.clipAction(fbx.animations[1] || fbx.animations[0]);
            idleAction.play();
        }
        document.getElementById('loading-screen').classList.add('hidden');
    });
}

function setupUI() {
    const knob = document.getElementById('joystick-knob');
    const container = document.getElementById('joystick-container');

    const handleMove = (e) => {
        if (!joystickActive) return;
        const rect = container.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        const dist = Math.min(Math.sqrt(dx*dx + dy*dy), 40);
        const angle = Math.atan2(dy, dx);
        joystickData.x = (Math.cos(angle) * dist) / 40;
        joystickData.y = (Math.sin(angle) * dist) / 40;
        knob.style.transform = `translate(${joystickData.x * 40}px, ${joystickData.y * 40}px)`;
    };

    container.addEventListener('pointerdown', (e) => { joystickActive = true; container.setPointerCapture(e.pointerId); handleMove(e); });
    container.addEventListener('pointermove', handleMove);
    container.addEventListener('pointerup', () => { joystickActive = false; joystickData = { x: 0, y: 0 }; knob.style.transform = `translate(0,0)`; });

    document.getElementById('play-btn').onclick = () => {
        document.getElementById('home-screen').classList.add('hidden');
        container.style.display = 'flex';
        document.getElementById('back-home-btn').classList.remove('hidden');
        document.getElementById('jump-btn').classList.remove('hidden');
    };

    document.getElementById('back-home-btn').onclick = () => {
        document.getElementById('home-screen').classList.remove('hidden');
        container.style.display = 'none';
        document.getElementById('back-home-btn').classList.add('hidden');
        document.getElementById('jump-btn').classList.add('hidden');
    };

    document.getElementById('settings-btn').onclick = () => document.getElementById('settings-menu').classList.remove('hidden');
    
    document.getElementById('save-settings').onclick = () => {
        config.groundColor = document.getElementById('ground-color').value;
        config.skyColor = document.getElementById('sky-color').value;
        config.charColor = document.getElementById('char-color').value;
        config.monkeyColor = document.getElementById('monkey-color')?.value || config.monkeyColor;

        localStorage.setItem('groundColor', config.groundColor);
        localStorage.setItem('skyColor', config.skyColor);
        localStorage.setItem('charColor', config.charColor);
        localStorage.setItem('monkeyColor', config.monkeyColor);
        
        scene.getObjectByName("Ground").material.color.set(config.groundColor);
        scene.background.set(new THREE.Color(config.skyColor));
        if (playerModel) playerModel.traverse(c => { if(c.isMesh) c.material.color.set(config.charColor); });
        monkeyMeshes.forEach(m => m.traverse(c => { if(c.isMesh) c.material.color.set(config.monkeyColor); }));

        document.getElementById('settings-menu').classList.add('hidden');
    };

    document.getElementById('jump-btn').onclick = () => {
        if(playerBody && Math.abs(playerBody.velocity.y) < 2) playerBody.velocity.y = 12;
    };
}

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    if (world) world.fixedStep();

    // Cloud Drift
    clouds.forEach(c => {
        c.position.x += 0.03;
        if (c.position.x > 75) c.position.x = -75;
    });

    scene.children.forEach(child => {
        if(child.userData.physicsBody) {
            child.position.copy(child.userData.physicsBody.position);
            child.quaternion.copy(child.userData.physicsBody.quaternion);
        }
    });

    if (playerModel && playerBody) {
        playerModel.position.set(playerBody.position.x, playerBody.position.y - 0.85, playerBody.position.z);
        if (joystickActive && (Math.abs(joystickData.x) > 0.1 || Math.abs(joystickData.y) > 0.1)) {
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
            forward.y = 0; forward.normalize();
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
            right.y = 0; right.normalize();
            const moveDir = forward.multiplyScalar(-joystickData.y).add(right.multiplyScalar(joystickData.x));
            playerBody.velocity.x = moveDir.x * 8;
            playerBody.velocity.z = moveDir.z * 8;
            playerModel.rotation.y = Math.atan2(moveDir.x, moveDir.z);
            if (walkAction && !walkAction.isRunning()) { idleAction?.fadeOut(0.2); walkAction.reset().fadeIn(0.2).play(); }
        } else {
            playerBody.velocity.x *= 0.9; playerBody.velocity.z *= 0.9;
            if (walkAction?.isRunning()) { walkAction.fadeOut(0.2); idleAction?.reset().fadeIn(0.2).play(); }
        }
        controls.target.lerp(playerModel.position, 0.1);
    }

    if (mixer) mixer.update(delta);
    if (controls) controls.update();
    renderer.render(scene, camera);
}

function createBuilding() {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 80, 10), new THREE.MeshPhysicalMaterial({ color: 0x88ccff, transmission: 0.9, roughness: 0.1 }));
    tower.position.set(40, 40, -40);
    scene.add(tower);
}