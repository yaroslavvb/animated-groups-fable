import { 
  DatGUI,
  
  hashCode,
  scaleByPixelRatio,
  getTextureScale,
  wrap, 
  normalizeColor,
  HSVtoRGB,
  generateColor,
  correctDeltaX,
  correctDeltaY,
  updatePointerDownData,
  updatePointerUpData,
  updatePointerMoveData,  
  correctRadius,
  resizeCanvas,
  normalizeTexture,
  textureToCanvas,
  downloadURI,
  isDefined, 
  fetchTextFiles, 
  hexToColor,
  pointerPrototype,
  
  getWebGLContext,
  getResolution,
  framebufferToTexture, 
  createProgram,
  compileShader,
  getUniforms, 
  initBlit, 
  blit, 
  createTextureAsync,
  Material, 
  Program, 
  resizeDoubleFBO, 
  createDoubleFBO,
  createFBO,
  
  compileShaders, 
  buildPrograms, 
  ST_NONE, ST_VERT, ST_FRAG, 
 } from "./modules.js";
 
 
  
  
// local variables 

let startTime;
let programs = [];
let displayMaterial;
let lastUpdateTime;
let colorUpdateTimer;
  
// Simulation section

function startGUI () {
  
    var gui = new DatGUI({ width: 300 });
    gui.add({ fun: onStartSimulation},'fun').name('Start Simulation');
    
    let simFolder = gui.addFolder('Simulation');

    simFolder.add(config, 'DYE_RESOLUTION', { 'high': 1024, 'medium': 512, 'low': 256, 'very low': 128 }).name('quality').onFinishChange(initFramebuffers);
    simFolder.add(config, 'SIM_RESOLUTION', { '32': 32, '64': 64, '128': 128, '256': 256, '512': 512 }).name('sim resolution').onFinishChange(initFramebuffers);
    simFolder.add(config, 'DENSITY_DISSIPATION', 0, 4.0).name('density diffusion');
    simFolder.add(config, 'VELOCITY_DISSIPATION', 0, 4.0).name('Velocity Diffusion');
    simFolder.add(config, 'PRESSURE', 0.0, 1.0).name('Pressure');
    simFolder.add(config, 'CURL', 0, 50, 0.01).name('Vorticity');
    
    gui.add(config, 'PAUSED').name('paused').listen();
    gui.add(config, 'clearDye').name('Clear Dye!');
    gui.add(config, 'clearVelocity').name('Clear Velocity!');
   
    gui.addColor(config, 'BACK_COLOR').name('background color');
    gui.add(config, 'TRANSPARENT').name('transparent');
    let captureFolder = gui.addFolder('Capture');
    captureFolder.add({ fun: captureScreenshot }, 'fun').name('take screenshot');

    gui.add(config, 'symmetry',symmetries).onFinishChange(onSymmetryChanged);
    //gui.add({ fun: onTestColor }, 'fun').name('test color');

    let splatFolder = gui.addFolder('splat');
    
    splatFolder.add(config, 'splatType', splatTypes).name('Splat Type');
    splatFolder.add(config, 'SPLAT_RADIUS', 0.01, 1.0).name('Splat Radius');
    splatFolder.add(config, 'ringAspect', 0.01, 0.99).name('Ring Aspect');
    
    splatFolder.add(config, 'SHADING').name('shading').onFinishChange(onUpdateKeywords);
    splatFolder.add(config, 'COLORFUL').name('colorful');
    splatFolder.add(config, 'SPLAT_COUNT', 1, 1000, 1).name('Splat Count');
    splatFolder.add(config, 'splatAlpha', 0, 1, 0.01).name('Splat Alpha');
    splatFolder.add({ fun: onRandomSplat}, 'fun').name('Random Splats');
    splatFolder.add(config, 'splatX', 0,1, 0.001).name('Splat X');
    splatFolder.add(config, 'splatY', 0,1, 0.001).name('Splat Y');
    splatFolder.add(config, 'splatDX', -100,100, 0.1).name('Splat DX');
    splatFolder.add(config, 'splatDY', -100,100, 0.1).name('Splat DY');
    splatFolder.add({ fun: onDoSplat}, 'fun').name('do splat!');
    
    gui.addColor(config, 'splatColor').name('splat Color');

}

function captureScreenshot () {
    let res = getResolution(gl,config.CAPTURE_RESOLUTION);
    let target = createFBO(gl, res.width, res.height, ext.formatRGBA.internalFormat, ext.formatRGBA.format, ext.halfFloatTexType, gl.NEAREST);
    render(target);

    let texture = framebufferToTexture(gl, target);
    texture = normalizeTexture(texture, target.width, target.height);

    let captureCanvas = textureToCanvas(texture, target.width, target.height);
    let datauri = captureCanvas.toDataURL();
    downloadURI('fluid.png', datauri);
    URL.revokeObjectURL(datauri);
}


//
//
//
function initFramebuffers () {
    let simRes = getResolution(gl,config.SIM_RESOLUTION);
    let dyeRes = getResolution(gl,config.DYE_RESOLUTION);

    const texType = ext.halfFloatTexType;
    const rgba    = ext.formatRGBA;
    const rg      = ext.formatRG;
    const r       = ext.formatR;
    const filtering = ext.supportLinearFiltering ? gl.LINEAR : gl.NEAREST;

    gl.disable(gl.BLEND);

    if (dye == null)
        dye = createDoubleFBO(gl, dyeRes.width, dyeRes.height, rgba.internalFormat, rgba.format, texType, filtering);
    else
        dye = resizeDoubleFBO(gl, programs.copyProgram, dye, dyeRes.width, dyeRes.height, rgba.internalFormat, rgba.format, texType, filtering);

    if (velocity == null)
        velocity = createDoubleFBO(gl, simRes.width, simRes.height, rg.internalFormat, rg.format, texType, filtering);
    else
        velocity = resizeDoubleFBO(gl, programs.copyProgram, velocity, simRes.width, simRes.height, rg.internalFormat, rg.format, texType, filtering);

    divergence =       createFBO(gl, simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);
    curl       =       createFBO(gl, simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);
    pressure   = createDoubleFBO(gl, simRes.width, simRes.height, r.internalFormat, r.format, texType, gl.NEAREST);

} // function initFramebuffers ()

function updateKeywords (cfg, material) {
    let kw = [];
    //if (cfg.SHADING) kw.push("SHADING");
    material.setKeywords(kw);
}

function onUpdateKeywords () {
    updateKeywords (config, displayMaterial);
}

//
//
//
function drawFrame() {
  
    const dt = calcDeltaTime();
    if (resizeCanvas(canvas))
        initFramebuffers();
    updateColors(dt);
    applyInputs();
    //updateColorStream(Date.now() - startTime);
    if (!config.PAUSED)
        simulationStep(dt);
    render(null);
    requestAnimationFrame(drawFrame);
}

//
//
//
function calcDeltaTime () {
    let now = Date.now();
    let dt = 0.5*(now - lastUpdateTime) / 1000;
    dt = Math.min(dt, 0.016666);
    lastUpdateTime = now;
    return dt;
}

//
//
//
function updateColors (dt) {
    if (!config.COLORFUL) return;

    colorUpdateTimer += dt * config.COLOR_UPDATE_SPEED;
    if (colorUpdateTimer >= 1) {
        colorUpdateTimer = wrap(colorUpdateTimer, 0, 1);
        pointers.forEach(p => {
            p.color = generateColor();
        });
    }
}

//
//
//
function drawInputStream(t){
  let c = Math.cos(t*0.001);
  let s = Math.sin(t*0.001);
  
  //let vx =  config.splatDX*c + config.splatDY*s;
  //let vy = -config.splatDX*s + config.splatDY*c;
  let r = config.SPLAT_RADIUS;
  let x =  config.splatX + r*s;
  let y =  config.splatY + r*c;
  let a = 100;
  let vx = r*c*a;
  let vy = -r*c*a;
  if( x > 0.5){
    x = 1-x;
    y = 1-y;
    
  }
  splat(x,y, vx, vy, hexToColor(config.splatColor));
  
}


function applyInputs() {
  
    //console.log('applyInputs():', splatStack.length);
    if (splatStack.length > 0){
        // auto generated splats 
        multipleSplats(splatStack.pop());
        console.log('splatStack:', splatStack.length);
    }
    
    // moving pointers 
    pointers.forEach(p => {
        if (p.moved) {
            p.moved = false;
            splatPointer(p);
        }
    });
    
    
}

//
//  perform single simulation step 
//
function simulationStep(dt) {
  
    //console.log('step:', dt);
    gl.disable(gl.BLEND);

    let curp = programs.curlProgram;
    
    curp.bind();
    gl.uniform2f(curp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(curp.uniforms.uVelocity, velocity.read.attach(0));
    blit(gl,curl);
    
    let vorp = programs.vorticityProgram;    
    vorp.bind();
    gl.uniform2f(vorp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(vorp.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(vorp.uniforms.uCurl, curl.attach(1));
    gl.uniform1f(vorp.uniforms.curl, config.CURL);
    gl.uniform1f(vorp.uniforms.dt, dt);
    blit(gl,velocity.write);
    velocity.swap();

    let divp = programs.divergenceProgram;
    divp.bind();
    gl.uniform2f(divp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(divp.uniforms.uVelocity, velocity.read.attach(0));
    blit(gl,divergence);

    let clp = programs.clearProgram;
    clp.bind();
    gl.uniform1i(clp.uniforms.uTexture, pressure.read.attach(0));
    gl.uniform1f(clp.uniforms.value, config.PRESSURE);
    blit(gl,pressure.write);
    pressure.swap();
    
    let prp = programs.pressureProgram;
    prp.bind();
    gl.uniform2f(prp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(prp.uniforms.uDivergence, divergence.attach(0));
    for (let i = 0; i < config.PRESSURE_ITERATIONS; i++) {
        gl.uniform1i(prp.uniforms.uPressure, pressure.read.attach(1));
        blit(gl,pressure.write);
        pressure.swap();
    }

    let gsp = programs.gradienSubtractProgram;
    gsp.bind();
    gl.uniform2f(gsp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    gl.uniform1i(gsp.uniforms.uPressure, pressure.read.attach(0));
    gl.uniform1i(gsp.uniforms.uVelocity, velocity.read.attach(1));
    blit(gl,velocity.write);
    velocity.swap();

    let adp = programs.advectionProgram;
    adp.bind();
    gl.uniform2f(adp.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
    if (!ext.supportLinearFiltering)
        gl.uniform2f(adp.uniforms.dyeTexelSize, velocity.texelSizeX, velocity.texelSizeY);
    let velocityId = velocity.read.attach(0);
    gl.uniform1i(adp.uniforms.uVelocity, velocityId);
    gl.uniform1i(adp.uniforms.uSource, velocityId);
    gl.uniform1f(adp.uniforms.dt, dt);
    gl.uniform1f(adp.uniforms.dissipation, config.VELOCITY_DISSIPATION);
    blit(gl,velocity.write);
    velocity.swap();

    if (!ext.supportLinearFiltering)
        gl.uniform2f(adp.uniforms.dyeTexelSize, dye.texelSizeX, dye.texelSizeY);
    gl.uniform1i(adp.uniforms.uVelocity, velocity.read.attach(0));
    gl.uniform1i(adp.uniforms.uSource, dye.read.attach(1));
    gl.uniform1f(adp.uniforms.dissipation, config.DENSITY_DISSIPATION);
    blit(gl,dye.write);
    dye.swap();
    
    applySymmetry();
    
} // function simulationStep(dt)

function render (target) {

    if (target == null || !config.TRANSPARENT) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.BLEND);        
    } else {
        gl.disable(gl.BLEND);
    }

    if(config.TRANSPARENT){
      if (target == null) 
        drawCheckerboard(target);
    } else {
        drawColor(target, hexToColor(config.BACK_COLOR));
    }

    drawDisplay(target);
} // function render (target)

function drawColor (target, color) {
    let cp = programs.colorProgram;
    cp.bind();
    gl.uniform4f(cp.uniforms.color, color.r, color.g, color.b, 1);
    blit(gl,target);
}

function drawCheckerboard (target) {
  
  let cbp = programs.checkerboardProgram;
    cbp.bind();
    gl.uniform1f(cbp.uniforms.aspectRatio, canvas.width / canvas.height);
    blit(gl,target);
}

function drawDisplay (target) {
    let width = target == null ? gl.drawingBufferWidth : target.width;
    let height = target == null ? gl.drawingBufferHeight : target.height;

    displayMaterial.bind();
    if (config.SHADING)
        gl.uniform2f(displayMaterial.uniforms.texelSize, 1.0 / width, 1.0 / height);
    gl.uniform1i(displayMaterial.uniforms.uTexture, dye.read.attach(0));

    blit(gl,target);
    
} // function drawDisplay (target)


//
//
//
function applyBlur (target, temp, iterations) {
  
  let bp = programs.blurProgram;
    bp.bind();
    for (let i = 0; i < iterations; i++) {
        gl.uniform2f(bp.uniforms.texelSize, target.texelSizeX, 0.0);
        gl.uniform1i(bp.uniforms.uTexture, target.attach(0));
        blit(gl,temp);

        gl.uniform2f(bp.uniforms.texelSize, 0.0, target.texelSizeY);
        gl.uniform1i(bp.uniforms.uTexture, temp.attach(0));
        blit(gl,target);
    }
}

//
//
//
function splatPointer(pointer) {
    let dx = pointer.deltaX * config.SPLAT_FORCE;
    let dy = pointer.deltaY * config.SPLAT_FORCE;
    splat(pointer.texcoordX, pointer.texcoordY, dx, dy, pointer.color);
}

function multipleSplats(amount) {
    for (let i = 0; i < amount; i++) {
        const color = generateColor();
        //color.r *= 10.0;
        //color.g *= 10.0;
        //color.b *= 10.0;
        const x = Math.random();
        const y = Math.random();
        const dx = 1000 * (Math.random() - 0.5);
        const dy = 1000 * (Math.random() - 0.5);
        splat(x, y, dx, dy, color);
    }
}


function splat(x, y, dx, dy, color) {
    //console.log('splat(', x.toFixed(3),y.toFixed(3),'dx:', dx.toFixed(3),dy.toFixed(3),'color:', color.r.toFixed(3), color.g.toFixed(3), color.b.toFixed(3));
    
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);        
    
    let prog = programs.splatProgram;
    switch(config.splatType){
      case 'gauss': 
        prog = programs.splatGaussProgram; 
        break;
      case 'disk': 
        prog = programs.splatDiskProgram; 
        break;
      case 'ring': 
        prog = programs.splatRingProgram; 
        break;        
    }
    
    const alpha = config.splatAlpha;

    prog.bind();
    
    gl.uniform1f(prog.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(prog.uniforms.point, x, y);
    gl.uniform4f(prog.uniforms.color, dx*alpha, dy*alpha, 0.0, alpha);
    let splatRadius = correctRadius(canvas, config.SPLAT_RADIUS / 100.0);
    gl.uniform1f(prog.uniforms.radius, splatRadius);
    
    if(config.splatType == 'ring')
      gl.uniform1f(prog.uniforms.ringAspect, config.ringAspect);
  
    blit(gl,velocity.read);      
        
    gl.uniform4f(prog.uniforms.color, color.r*alpha, color.g*alpha, color.b*alpha, alpha);
    blit(gl,dye.read);    
    
    applySymmetry();
        
}

function applySymmetry(){
    
    if(config.symmetry == 'none') 
      return;

    gl.disable(gl.BLEND);        
    // apply symmetrization 
    // velocity symmetrization 
    const svp = programs.symVelocityProgram;
    svp.bind();
    gl.uniform1i(svp.uniforms.uTarget, velocity.read.attach(0));
    blit(gl,velocity.write);
    velocity.swap();

    // dye symmetrization
    const sdp = programs.symDyeProgram;
    
    sdp.bind();
    gl.uniform1i(sdp.uniforms.uTarget, dye.read.attach(0));
    blit(gl,dye.write);
    dye.swap();

}

function onClearVelocity(){
  
    gl.disable(gl.BLEND);

    let cp = programs.colorProgram;
    cp.bind();
    gl.uniform4f(cp.uniforms.color, 0,0,0,0);
    blit(gl,velocity.write);
    velocity.swap();
          
}


function onClearDye(){
  
    //const prog = programs.clearV3Program;
    //prog.bind();
    //gl.uniform3f(prog.uniforms.value, 0., 0., 0.);    
    gl.disable(gl.BLEND);
    
    let cp = programs.colorProgram;
    cp.bind();
    gl.uniform4f(cp.uniforms.color, 0,0,0,0);
    blit(gl,dye.write);

    //gl.uniform4f(prog.uniforms.value, 0., 0., 0.,-);    
    //    drawColor(target, hexToColor(config.BACK_COLOR));
    
    //blit(gl,dye.write);
    dye.swap();
      
}


function addUIListeners(){
  
  canvas.addEventListener('mousedown', e => {
      let posX = scaleByPixelRatio(e.offsetX);
      let posY = scaleByPixelRatio(e.offsetY);
      let pointer = pointers.find(p => p.id == -1);
      if (pointer == null)
          pointer = new pointerPrototype();
      updatePointerDownData(canvas, pointer, -1, posX, posY);
  });

  canvas.addEventListener('mousemove', e => {
      let pointer = pointers[0];
      if (!pointer.down) return;
      let posX = scaleByPixelRatio(e.offsetX);
      let posY = scaleByPixelRatio(e.offsetY);
      updatePointerMoveData(canvas, pointer, posX, posY);
  });

  window.addEventListener('mouseup', () => {
      updatePointerUpData(canvas, pointers[0]);
  });

  // Touch. Each finger has its own pointer, found by the touch's identifier, so fingers can land and lift in any
  // order; pointers[0] stays the mouse's. Positions are page coordinates: the canvas sits at the top left of the
  // page (the mouse handlers use offsetX/offsetY), and reading them needs no layout.
  // Until 29 Nov 2026 touchstart called updatePointerDownData without its first argument, canvas, so it threw
  // TypeError on every touch and no finger ever registered: on an iPad only the trackpad stirred the fluid.
  const touchPointer = touch => pointers.find((p, i) => i > 0 && p.down && p.id == touch.identifier);

  canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      const touches = e.changedTouches;
      for (let i = 0; i < touches.length; i++) {
          let pointer = pointers.find((p, j) => j > 0 && !p.down);
          if (pointer == null) {
              pointer = new pointerPrototype();
              pointers.push(pointer);
          }
          let posX = scaleByPixelRatio(touches[i].pageX);
          let posY = scaleByPixelRatio(touches[i].pageY);
          updatePointerDownData(canvas, pointer, touches[i].identifier, posX, posY);
      }
  }, { passive: false });

  canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      const touches = e.changedTouches;
      for (let i = 0; i < touches.length; i++) {
          let pointer = touchPointer(touches[i]);
          if (pointer == null) continue;
          let posX = scaleByPixelRatio(touches[i].pageX);
          let posY = scaleByPixelRatio(touches[i].pageY);
          updatePointerMoveData(canvas, pointer, posX, posY);
      }
  }, { passive: false });

  const onTouchEnd = e => {
      const touches = e.changedTouches;
      for (let i = 0; i < touches.length; i++) {
          let pointer = touchPointer(touches[i]);
          if (pointer != null)
              updatePointerUpData(canvas, pointer);
      }
  };
  window.addEventListener('touchend', onTouchEnd);
  window.addEventListener('touchcancel', onTouchEnd);

  window.addEventListener('keydown', e => {
      if (e.code === 'KeyP')
          config.pPpD = !config.PAUSED;
      if (e.key === ' ')
          //splatStack.push(parseInt(Math.random() * 20) + 5);
          splatStack.push(config.SPLAT_COUNT);
        
  });
} // function addUIListeners()


function onStartSimulation(){
  
  if(!isDefined(simulationStarted))
    fetchTextFiles(Shaders, onShadersLoaded, reportLoadingFailure);
    
}

function onRandomSplat(){
  
   splatStack.push(config.SPLAT_COUNT);
   
} 

function onDoSplat(){
  
  console.log('doSplat this:', config.splatColor);
  let c = config.splatColor;
  
  splat(config.splatX,config.splatY, config.splatDX,config.splatDY,hexToColor(config.splatColor));
  
}

function onSymmetryChanged(){
  console.log('symmetry:', config.symmetry);
}

function onShadersLoaded(){

  //printFiles(Shaders);
  compileShaders(gl, ext, Shaders);
  buildPrograms(gl, Programs, Shaders);
  initSimulation();
  
  for(const prp in Programs){
    console.log('prg:', prp, 'prog: ', Programs[prp].program);
    programs[prp] = Programs[prp].program;
  }
  
  console.log('replacing programs done');
  simulationStarted = true; 

  onClearDye();
  
  startTime = Date.now();
  console.log('startTime:', startTime);
  drawFrame();
  
}

function printFiles(files){
  
  console.log('printFiles()');
  for(const prop in files){    
    let file = files[prop]; 
    let txt = file.txt;
    if(isDefined(txt)){
      console.log('url:', file.url, 'txt:', txt.split('\n')[0]);
    } else {
      console.error('url:', file.url, 'txt: undefined');      
    }
  }
}

function reportLoadingFailure(files){
  console.error('failed to load files');  
  for(const prop in files){    
    let file = files[prop]; 
    if(!isDefined(file.txt))
      console.error('failed to load:', file.url);
  }  
}

//
// simulation code start 
//
const canvas = document.getElementsByTagName('canvas')[0];
resizeCanvas(canvas);

let simulationStarted;

let symmetries = [
   'none', 
   '2222'
  ];
  
const splatTypes = [
  'gauss',
  'disk',
  'ring'
];

let config = {
    SIM_RESOLUTION: 128,
    DYE_RESOLUTION: 1024,
    CAPTURE_RESOLUTION: 1024,
    DENSITY_DISSIPATION: 0.1,
    VELOCITY_DISSIPATION: 0.01,
    PRESSURE: 0.8,
    PRESSURE_ITERATIONS: 20,
    CURL: 1, 


    splatType: splatTypes[0],
    splatBlend:  false,
    SPLAT_RADIUS: 0.25,
    ringAspect: 0.5,
    SPLAT_FORCE: 6000,
    SHADING: true,
    COLORFUL: true,
    COLOR_UPDATE_SPEED: 10,
    PAUSED: false,
    clearDye: onClearDye,
    clearVelocity: onClearVelocity,

    SPLAT_COUNT: 1, 
    BACK_COLOR: '#000000', //{ r: 0, g: 0, b: 0 },
    TRANSPARENT: true,
    
    splatX: 0.3,
    splatY: 0.5,
    splatDX: 50,
    splatDY: 0,
    splatAlpha: 0.3,
    splatColor: '#FF0000', // { h: 350, s: 0.9, v: 0.3 }, //[255, 0, 0, 1],
    symmetry: symmetries[0],    
}

//
// mouse of touch pointers
//
let pointers = [];
let splatStack = [];
pointers.push(new pointerPrototype());

const { gl, ext } = getWebGLContext(canvas);

if (!ext.supportLinearFiltering) {
    config.DYE_RESOLUTION = 512;
    config.SHADING = false;
}

startGUI();

let Shaders = {  
  displayShaderSource:  {url: 'frag/displayShader.glsl',          type:ST_NONE}, // compiled after applying options 
  baseVertexShader:     {url: 'frag/baseVertexShader.glsl',       type:ST_VERT},
  blurVertexShader:     {url: 'frag/blurVertexShader.glsl',       type:ST_VERT},
  advectionShader:      {url: 'frag/advectionShader.glsl',        type:ST_FRAG, opt: (ext.supportLinearFiltering ? null : ['MANUAL_FILTERING'])},
  blurShader:           {url: 'frag/blurShader.glsl',             type:ST_FRAG},
  checkerboardShader:   {url: 'frag/checkerboardShader.glsl',     type:ST_FRAG},
  clearShader:          {url: 'frag/clearShader.glsl',            type:ST_FRAG},
  clearV3Shader:        {url: 'frag/clearV3Shader.glsl',          type:ST_FRAG},
  colorShader:          {url: 'frag/colorShader.glsl',            type:ST_FRAG},
  copyShader:           {url: 'frag/copyShader.glsl',             type:ST_FRAG},
  curlShader:           {url: 'frag/curlShader.glsl',             type:ST_FRAG},
  divergenceShader:     {url: 'frag/divergenceShader.glsl',       type:ST_FRAG},
  gradientSubtractShader:{url:'frag/gradientSubtractShader.glsl', type:ST_FRAG},
  pressureShader:       {url: 'frag/pressureShader.glsl',         type:ST_FRAG},
  
  splatGaussShader:     {url: 'frag/splatGaussShader.glsl',       type:ST_FRAG},
  splatDiskShader:      {url: 'frag/splatDiskShader.glsl',        type:ST_FRAG},
  splatRingShader:      {url: 'frag/splatRingShader.glsl',        type:ST_FRAG},

  vorticityShader:      {url: 'frag/vorticityShader.glsl',        type:ST_FRAG},
  sym_2222_DyeShader:     {url: 'frag/sym_2222_DyeShader.glsl',           type:ST_FRAG},
  sym_2222_VelocityShader:{url: 'frag/sym_2222_VelocityShader.glsl',      type:ST_FRAG},
};


let Programs = {
 blurProgram:            { vsName:'blurVertexShader', fsName: 'blurShader'},
 copyProgram:            { vsName:'baseVertexShader', fsName: 'copyShader'},
 clearProgram:           { vsName:'baseVertexShader', fsName: 'clearShader'},
 clearV3Program:         { vsName:'baseVertexShader', fsName: 'clearV3Shader'},
 colorProgram:           { vsName:'baseVertexShader', fsName: 'colorShader'},
 checkerboardProgram:    { vsName:'baseVertexShader', fsName: 'checkerboardShader'},

 splatGaussProgram:      { vsName:'baseVertexShader', fsName: 'splatGaussShader'},
 splatDiskProgram:       { vsName:'baseVertexShader', fsName: 'splatDiskShader'},
 splatRingProgram:       { vsName:'baseVertexShader', fsName: 'splatRingShader'},
 advectionProgram:       { vsName:'baseVertexShader', fsName: 'advectionShader'},
 divergenceProgram:      { vsName:'baseVertexShader', fsName: 'divergenceShader'},
 curlProgram:            { vsName:'baseVertexShader', fsName: 'curlShader'},
 vorticityProgram:       { vsName:'baseVertexShader', fsName: 'vorticityShader'},
 pressureProgram:        { vsName:'baseVertexShader', fsName: 'pressureShader'},
 gradienSubtractProgram: { vsName:'baseVertexShader', fsName: 'gradientSubtractShader'},
 symDyeProgram:          { vsName:'baseVertexShader', fsName: 'sym_2222_DyeShader'},
 symVelocityProgram:     { vsName:'baseVertexShader', fsName: 'sym_2222_VelocityShader'},
};

//
// buffers 
//
let dye;
let velocity;
let divergence;
let curl;
let pressure;

function initSimulation(){

  displayMaterial = new Material(gl, Shaders.baseVertexShader.shader, Shaders.displayShaderSource.txt);

  updateKeywords(config, displayMaterial);
  initFramebuffers();

  initBlit(gl);
  addUIListeners();
  
  lastUpdateTime = Date.now();
  colorUpdateTimer = 0.0;
    
}
