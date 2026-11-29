import { 

  DatGUI,  
  isDefined, 
  
  resizeCanvas,
  getWebGLContext,
  fetchTextFiles, 
  ST_NONE, 
  ST_VERT,
  ST_FRAG,
  compileShaders, 
  buildPrograms, 
  blit,
  initBlit, 
 } from "./modules.js";
 
 
function createTests() {
  
    let config = {
      activeCanvas: 0,
      splatR: 0.1,
      splatX: 0.1,
      splatY: 0.1,
      splatX1: 0.9,
      splatY1: 0.9,
      splatCount: 2,
    };
    
    var gui = new DatGUI({ width: 300 });
        
    gui.add({ fun: onLoadShaders},'fun').name('Load Shaders');    
    gui.add(config, 'activeCanvas', 0, 3, 1);
    gui.add({ fun: onDrawCheckerboard},'fun').name('Draw Checkerboard');
    gui.add(config, 'splatX', -1,1,0.0001);
    gui.add(config, 'splatY', -1,1,0.0001);    
    gui.add(config, 'splatR', -1,1,0.0001);    
    gui.add({ fun: onDrawSplat},'fun').name('Draw Splat');
    gui.add({ fun: onOverlaySplat},'fun').name('Overlay Splat');
    gui.add(config, 'splatX1', -1,1,0.0001);    
    gui.add(config, 'splatY1', -1,1,0.0001);    
    gui.add(config, 'splatCount', 1,100000, 1);    
    gui.add({ fun: onMultiSplats} ,'fun').name('Multi Splats');
        
    const canvases = [
      document.getElementById('canvas1'),
      document.getElementById('canvas2'),
      document.getElementById('canvas3'),
      document.getElementById('canvas4')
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
    for(let i = 0; i < canvases.length; i++){
      resizeCanvas(canvases[i]);
    }

    let gCtx = getWebGLContexts(canvases);
    
    //
    // internal functions
    //
             
    function onDrawCheckerboard(){
      let ac = config.activeCanvas;
      drawCheckerboard (gCtx[ac].gl, compProg[ac].programs, canvases[ac], null);
    }

    function onDrawSplat(){
      let ac = config.activeCanvas;
      let 
        x = config.splatX, 
        y = config.splatY, 
        color = {r:1, g:0., b:0}, 
        radius = config.splatR;
      
      drawSplat (gCtx[ac].gl, compProg[ac].programs, canvases[ac], null, color,  x, y,radius);
        
    }

    function onOverlaySplat(){
      onDrawCheckerboard();
      onDrawSplat();
      
    }

    function onMultiSplats(){
      
      onDrawCheckerboard();
      
      let ac = config.activeCanvas;
      let 
        x1 = config.splatX, 
        y1 = config.splatY, 
        x2 = config.splatX1, 
        y2 = config.splatY1, 
        count = config.splatCount,
        color = {r:1, g:0., b:0}, 
        radius = config.splatR;
      let startTime = Date.now();
      drawMultiSplats (gCtx[ac].gl, compProg[ac].programs, canvases[ac], null, color,  x1, y1, x2, y2, count, radius);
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
      
      for(let i = 0; i < 4; i++){
        compProg.push({shaders:cloneObject(Shaders, 2), programs: cloneObject(Programs, 2)});
      }

      for(let i = 0; i < gCtx.length; i++){
          makePrograms(gCtx[i], compProg[i].shaders, compProg[i].programs);            
      }      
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

function drawMultiSplats (gl, programs, canvas, target, color,  x1, y1, x2, y2, count, radius) {
  
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.BLEND);        
  initBlit(gl); 
  
  let prog = programs.splatGauss.program;
  //console.log('prog:', prog);
  const alpha = 0.5;//config.splatAlpha;
  prog.bind();
  let thickness = 0.00001;
  let 
      nx = 73, 
      ny = 79;
  gl.uniform1f(prog.uniforms.aspectRatio, canvas.width / canvas.height);
  gl.uniform1f(prog.uniforms.radius, thickness);
  gl.uniform4f(prog.uniforms.color, color.r*alpha, color.g*alpha, color.b*alpha, alpha);

  for(let i = 0; i < count; i++){
        
    //let x = lerp(x1, x2, i/(count));
    //let y = lerp(y1, y2, i/(count));
    let speed = thickness*6.28;
    let x = 0.5*(1 + Math.sin(nx*i*speed));
    let y = 0.5*(1 + Math.cos(ny*i*speed));
    
    //drawSplat(gl, programs, canvas, target, color,  x,y,radius);
    gl.uniform2f(prog.uniforms.point, x, y);
    blit(gl,target); 
    
  }
  
  
}

function drawSplat (gl, programs, canvas, target, color,  x=0, y=0,radius=1) {
  
    //console.log('drawSplat()');

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);        
    initBlit(gl); 
    
    let prog = programs.splatGauss.program;
    //console.log('prog:', prog);
    const alpha = 0.5;//config.splatAlpha;

    prog.bind();
    
    gl.uniform1f(prog.uniforms.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(prog.uniforms.point, x, y);
    gl.uniform1f(prog.uniforms.radius, radius);
    gl.uniform4f(prog.uniforms.color, color.r*alpha, color.g*alpha, color.b*alpha, alpha);
    blit(gl,target); 

}

function drawCheckerboard (gl, programs, canvas, target) {
    let cbp = programs.checkerboard.program;
    cbp.bind();
    gl.uniform1f(cbp.uniforms.aspectRatio, canvas.width / canvas.height);
    initBlit(gl); 
    blit(gl,target);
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

function getWebGLContexts(canv){
    let ctx = [];
    for(let i = 0; i < canv.length; i++)
      ctx[i] = getWebGLContext (canv[i]);
    return ctx;
}

function lerp(u, v, t){
  return u*(1-t) + v*t;
}


export function testMultyGL(){
  createTests();
}