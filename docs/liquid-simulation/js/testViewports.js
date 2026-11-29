import { 

  DatGUI,  
  isDefined, 
  hexToColor,
  resizeCanvas,
  getWebGLContext,
  fetchTextFiles, 
  ST_NONE, 
  ST_VERT,
  ST_FRAG,
  compileShaders, 
  buildPrograms, 
  blit,
  blitVP,
  initBlit, 
 } from "./modules.js";
 
 
function createTests() {
  
    let config = {
      activeCanvas: 0,
      splatR: 0.01,
      splatX: 0.1,
      splatY: 0.1,
      splatColor: '#ff0000aa',
      splatCount: 1000,
      nx: 17,
      ny:19,
    };
    
    var gui = new DatGUI({ width: 300 });
        
    gui.add({ fun: onLoadShaders},'fun').name('Load Shaders');    
    gui.add(config, 'activeCanvas', 0, 3, 1);
    gui.add({ fun: onDrawCheckerboard},'fun').name('Draw Checkerboard');
    gui.add(config, 'splatX', -1,1,0.0001);
    gui.add(config, 'splatY', -1,1,0.0001);    
    gui.add(config, 'splatR', -1,1,0.0001);    
    gui.add(config, 'nx', 1,100,1);    
    gui.add(config, 'ny', 1,100,1);    
    gui.addColor(config, 'splatColor');    
    gui.add({ fun: onDrawSplat},'fun').name('Draw Splat');
    gui.add({ fun: onClear},'fun').name('Clear!');
    gui.add(config, 'splatCount', 1,100000, 1);    
    gui.add({ fun: onMultiSplats} ,'fun').name('Multi Splats');
        
    const glCanvas = document.getElementById('glCanvas');
    const overlayCanvas = document.getElementById('overlay');
    const viewports = [
          {left: 10, bottom:10, width:200, height:200},
          {left: 220, bottom:10, width:500, height:200},
          {left: 10, bottom:220, width:200, height:400},
          {left: 10, bottom:10, width:1200, height:900},
      ];
    
        
    const Shaders = {  
        displayShaderSource:  {url: 'frag/displayShader.glsl',          type:ST_NONE}, 
        baseVertexShader:     {url: 'frag/baseVertexShader.glsl',       type:ST_VERT},
        splatGaussShader:     {url: 'frag/splatGaussShader.glsl',       type:ST_FRAG},
        checkerboardShader:   {url: 'frag/checkerboardShader.glsl',     type:ST_FRAG},
    };
    
    let Programs = {
      splatGauss:      { vsName:'baseVertexShader', fsName: 'splatGaussShader'},
      checkerboard:    { vsName:'baseVertexShader', fsName: 'checkerboardShader'},
    };
    
    const compProg = [];
    
    resizeCanvas(glCanvas);
    resizeCanvas(overlayCanvas);
    
    
    // we want to preserve previous drawing buffer
    let gCtx = getWebGLContext(glCanvas, {preserveDrawingBuffer: true}); 
    let drawCtx =  overlayCanvas.getContext('2d');
    addEventListeners(glCanvas, overlayCanvas);
    onLoadShaders();
    
    // 
    //
    // internal functions
    //
    function addEventListeners(glCanvas, drawCanvas){
      
      let mouseDown = false;
      let lastX = 0, lastY = 0;
      drawCanvas.addEventListener('mousedown', e => {
          let posX = e.offsetX/drawCanvas.width;
          let posY = 1- (e.offsetY/drawCanvas.height);
          lastX = posX;
          lastY = posY;
          mouseDown = true;
          //let color = hexToColor(config.splatColor);
          //drawCtx.lineWidth = 1;
          //drawCtx.strokeRect(e.offsetX,e.offsetY, 10,10);
          
      });

      drawCanvas.addEventListener('mousemove', e => {
          if(!mouseDown) return;
          let posX = e.offsetX/drawCanvas.width;
          let posY = 1- (e.offsetY/drawCanvas.height);
          let len = distance2D(lastX, lastY, posX, posY);
          let r = config.splatR;
          let count = len/(r);
          for(let i = 0; i < count; i++){
            let t = i/count;
            let x = lerp(lastX, posX, t);
            let y = lerp(lastY, posY, t); 
            let color = hexToColor(config.splatColor); 
            drawSplat(gCtx.gl, Programs, glCanvas, null, color, x,y,r); 
          }
          lastX = posX;
          lastY = posY;
      });

      window.addEventListener('mouseup', () => {
        mouseDown = false;
      });
    }
    
             
    function onDrawCheckerboard(){
      let ac = config.activeCanvas;
      let gl =  gCtx.gl;
      gl.viewport(0,0,glCanvas.width, glCanvas.height);
      
      drawCheckerboard (gCtx.gl, Programs, glCanvas, null, glCanvas.width/glCanvas.height);
      
    }

    function onDrawSplat(){
      
      let ac = config.activeCanvas;
      let 
        x = config.splatX, 
        y = config.splatY, 
        color = hexToColor(config.splatColor), 
        radius = config.splatR;
      gCtx.gl.viewport(0,0,glCanvas.width, glCanvas.height);
      drawSplat(gCtx.gl, Programs, glCanvas, null, color,  x, y,radius);
        
    }

    function onClear(){
      let gl = gCtx.gl;
      gl.clearColor(0,0,0,0);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    }

    function onMultiSplats(){
      
      //onDrawCheckerboard();
      
      let 
        count = config.splatCount,
        color = hexToColor(config.splatColor),
        radius = config.splatR;
      let startTime = Date.now();
      let vp = {left:10, bottom:10, width:overlayCanvas.width-20, height:overlayCanvas.height-20};//viewports[3];
      gCtx.gl.viewport(vp.left,vp.bottom,  vp.width, vp.height);
      gCtx.gl.scissor(vp.left,vp.bottom,  vp.width, vp.height);
      let aspect = vp.width/vp.height;
      drawLissagous(gCtx.gl, Programs, glCanvas, null, color,  count, radius, aspect, config.nx, config.ny);

      let delta = Date.now() - startTime; 
      console.log('time: ', delta);
    }

    function onLoadFail(){
      
      let files = Shaders;
      console.error('failed to load shaders:');  
      for(const prop in files){    
        let file = files[prop]; 
        if(!isDefined(file.txt))
          console.error('failed to load: ', prop, "->", file.url);
      }  
    }
    
    function onShadersLoaded(){

      console.log("onShadersLoaded()");
      
      makePrograms(gCtx, Shaders, Programs);            
            
    }
        
    function onLoadShaders (){
      
       fetchTextFiles(Shaders, onShadersLoaded, onLoadFail);
        
    }
 
} //initTest()


function cloneObject(srcObj, level=1){
   if(level < 1)
     return srcObj; 
   if(level == 1)
     return Object.assign({}, srcObj);
   let outObj = {};
   for(const key in srcObj){    
      let inobj = srcObj[key];
      if(level > 0) 
        outObj[key] = cloneObject(inobj, level-1);
      else 
        outObj[key] = inobj;
   }
   return outObj;
}


function makePrograms(ctx, shaders, programs){
  
  console.log('buildPrograms(), ctx:', ctx);
  let gl = ctx.gl;
  let ext = ctx.ext;
  console.log('shaders:', shaders);
  
  console.log('gl:', gl, 'ext:', ext);
  let res1 = compileShaders(gl, ctx.ext, shaders);
  let res2 = buildPrograms(gl, programs, shaders);
  console.log('compileShaders:', res1, 'buildPrograms:', res2);
}

function drawLissagous (gl, programs, canvas, target, color,  count, radius, aspect, nx, ny) {
  
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.BLEND);        
  initBlit(gl); 
  
  let prog = programs.splatGauss.program;
  //console.log('prog:', prog);
  const alpha = 0.5;//config.splatAlpha;
  prog.bind();

  gl.uniform1f(prog.uniforms.aspectRatio, aspect);
  gl.uniform1f(prog.uniforms.radius, radius*radius);
  gl.uniform4f(prog.uniforms.color, color.r*alpha, color.g*alpha, color.b*alpha, alpha);

  for(let i = 0; i < count; i++){
        
    //let x = lerp(x1, x2, i/(count));
    //let y = lerp(y1, y2, i/(count));
    let speed = 2*radius/Math.max(nx,ny);
    let x = 0.5*(1 + Math.sin(nx*i*speed));
    let y = 0.5*(1 + Math.cos(ny*i*speed));
    
    //drawSplat(gl, programs, canvas, target, color,  x,y,radius);
    gl.uniform2f(prog.uniforms.point, x, y);
    blitVP(gl,target); 
    
  }
  
  
}

function drawSplat (gl, programs, canvas, target, color,  x=0, y=0,radius=1, aspect=1) {
  
    //console.log('drawSplat()');

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);        
    initBlit(gl); 
    
    let prog = programs.splatGauss.program;
    //console.log('prog:', prog);
    const alpha = color.a;

    prog.bind();
    
    gl.uniform1f(prog.uniforms.aspectRatio, aspect);
    gl.uniform2f(prog.uniforms.point, x, y);
    gl.uniform1f(prog.uniforms.radius, radius*radius);
    gl.uniform4f(prog.uniforms.color, color.r*alpha, color.g*alpha, color.b*alpha, alpha);
    blitVP(gl,target); 

}

function drawCheckerboard (gl, programs, canvas, target, aspect=1) {
    let cbp = programs.checkerboard.program;
    cbp.bind();
    gl.uniform1f(cbp.uniforms.aspectRatio, aspect);
    initBlit(gl); 
    blitVP(gl,target);
}    


function fillCanvas(canvas, fill){
  
  const ctx = canvas.getContext('2d');
  if(ctx == null) {
    console.log('can\'t get 2d context');
    return;
  }        
  ctx.fillStyle = fill;
  ctx.fillRect(10, 10, canvas.width-20, canvas.height-20);
}

function lerp(u, v, t){
  return u*(1-t) + v*t;
}

function distance2D(x,y,x1,y1){
  x -= x1;
  y -= y1;
  return Math.sqrt(x*x + y*y);
}
  

export function testViewports(){
  createTests();
}