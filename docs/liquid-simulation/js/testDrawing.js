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
  CanvasTransform, 
  iPlane, 
  iSphere,   
  iDrawSplane,
  splaneToString,

  Group_WP, 
  
 } from "./modules.js";
 
const SPLANE_STYLE = {lineWidth:1, shadowWidth:10};

 
function createTests() {
    
    let config = {
      drawingColor: '#ff0000aa',
      zoom: 1, 
      centerX: 0,
      centerY: 0,
      gridStepX: 1,
      gridStepY: 1,           
      lineWidth: 1,
    };
    
    var gui = new DatGUI({ width: 300 });
                
    gui.add(config, 'zoom', 0.01, 100, 0.01).name('Zoom').onChange(onZoom);
    gui.add(config, 'centerX', -10, 10, 0.001).name('Center X').onChange(onRepaint);
    gui.add(config, 'centerY', -10, 10, 0.001).name('Center Y').onChange(onRepaint)
    gui.add(config, 'gridStepX', 0.01, 1, 0.001).name('Grid Step X').onChange(onRepaint);
    gui.add(config, 'gridStepY', 0.01, 1, 0.001).name('Grid Step Y').onChange(onRepaint);
    gui.add(config, 'lineWidth', 0.1, 10, 0.1).name('Grid Line Width').onChange(onRepaint);
    gui.add({ fun: onDrawGrid},'fun').name('Draw Grid');
    gui.add({ fun: onDrawAxes},'fun').name('Draw Axes');
    gui.add({ fun: onClearOverlay},'fun').name('Clear Overlay');
    gui.add({ fun: onDrawPlane},'fun').name('Draw Plane');
    gui.add({ fun: onDrawGroup},'fun').name('Draw Group');
    gui.addColor(config, 'drawingColor');    
        
    const glCanvas = document.getElementById('glCanvas');
    const overlayCanvas = document.getElementById('overlay');
            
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
    let overlayCtx =  overlayCanvas.getContext('2d');
    
    addEventListeners(glCanvas, overlayCanvas);
    onLoadShaders();
    onRepaint();
    
    // 
    //
    // internal functions
    //
    function addEventListeners(glCanvas, drawCanvas){
      
      let mouseDown = false;
      let lastX = 0, lastY = 0;
      drawCanvas.addEventListener('mousedown', e => {
          let posX = e.offsetX;
          let posY = e.offsetY;
          lastX = posX;
          lastY = posY;
          mouseDown = true;
          
      });

      drawCanvas.addEventListener('mousemove', e => {
          if(!mouseDown) return;
          let posX = e.offsetX;
          let posY = e.offsetY;
          lastX = posX;
          lastY = posY;
      });

      window.addEventListener('mouseup', () => {
        mouseDown = false;
      });
      window.addEventListener('resize', () => {
        onRepaint();
      });
    }  // function addEventListeners(glCanvas, drawCanvas)
    

    function onZoom(){
        onRepaint();
    }

    function onDrawGroup(){
      
      let groupGen = new Group_WP({type:'2222'});
      
      let group = groupGen.getGroup();
      console.log('group:', group);
      let fd = group.s;

      let ct = new CanvasTransform({canvas:overlayCanvas, zoom: config.zoom, center:[config.centerX, config.centerY]});
      for(let i = 0; i < fd.length; i++){
        iDrawSplane(fd[i], overlayCtx, ct, SPLANE_STYLE);
      }
      
    }

    function onDrawPlane(){
      
      let pl = iPlane([1,0,0,0.5]);
      let sp = iSphere([0.1,0,0,0.5]);
      let ct = new CanvasTransform({canvas:overlayCanvas, zoom: config.zoom, center:[config.centerX, config.centerY]});
      console.log('pl:',splaneToString(pl, 5));
      console.log('sp:',splaneToString(sp, 5));
      
      iDrawSplane(sp, overlayCtx, ct, SPLANE_STYLE);
      iDrawSplane(pl, overlayCtx, ct, SPLANE_STYLE);
    }

    function onRepaint(){
      
      resizeCanvas(overlayCanvas);
      onClearOverlay();
      onDrawGrid();
      //onDrawPlane();
    }
    
    function onClearOverlay(){
      overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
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
 
    function onDrawAxes(){
      
      let ct = new CanvasTransform({canvas:overlayCanvas, zoom: config.zoom, center:[config.centerX, config.centerY]});
      drawAxes(overlayCtx, overlayCanvas, ct, 3, '#000');
      
    }
    
    function onDrawGrid(){
      
      let ct = new CanvasTransform({canvas:overlayCanvas, zoom: config.zoom, center:[config.centerX, config.centerY]});
      let minStep = 5*ct.getPixelSize();
      
      if(config.gridStepX/1000 > minStep){
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/1000, config.gridStepY/100, 0.1, '#0005');
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/200, config.gridStepY/20, 0.1, '#000A');
      } 
      if(config.gridStepX/100 > minStep){
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/100, config.gridStepY/100, 0.2, '#0005');
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/20, config.gridStepY/20, 0.2, '#000A');
      }
      if(config.gridStepX/10 > minStep){
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/10, config.gridStepY/10, 0.2, '#000');
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX/2, config.gridStepY/2, 0.4, '#000');
      }
      if(config.gridStepX > minStep){
        drawGrid(overlayCtx, overlayCanvas, ct, config.gridStepX, config.gridStepY, 1, '#000');
        drawGrid(overlayCtx, overlayCanvas, ct, 5*config.gridStepX, 5*config.gridStepY, 1.5, '#000');
      }
      drawAxes(overlayCtx, overlayCanvas, ct, 3, '#000');
      
    }
     
} //initTest()


function drawGrid(context, canvas, canvasTransform, gridStepX, gridStepY, lineWidth, lineColor){

  let ct = canvasTransform;
  let spt0 = [0,canvas.height];
  let spt1 = [canvas.width, 0];
  let wpt0 = [];
  let wpt1 = [];
        
  ct.invTransform(spt0, wpt0);
  ct.invTransform(spt1, wpt1);
  let stepX = gridStepX;
  let stepY = gridStepY;
  
  let i0 = Math.floor(wpt0[0]/stepX);
  let i1 = Math.ceil(wpt1[0]/stepX);
  let j0 = Math.floor(wpt0[1]/stepY);
  let j1 = Math.ceil(wpt1[1]/stepY);
  
  let ymin = wpt0[1];
  let ymax = wpt1[1];
  let xmin = wpt0[0];
  let xmax = wpt1[0];
  
  context.strokeStyle = lineColor;
  context.lineWidth = lineWidth;
  
  context.beginPath();           
  for(let i = i0; i <= i1; i++){
    let wpnt0 = [i*stepX, ymin];
    let wpnt1 = [i*stepX, ymax];
    let spnt0 = [0,0];
    let spnt1 = [0,0];        
    ct.transform(wpnt0, spnt0);
    ct.transform(wpnt1, spnt1);
    
    context.moveTo(Math.floor(spnt0[0]), Math.floor(spnt0[1]));
    context.lineTo(Math.floor(spnt1[0]), Math.floor(spnt1[1]));        
  }
  context.stroke();      

  context.beginPath();           
  for(let j = j0; j <= j1; j++){
    let wpnt0 = [xmin, j*stepY];
    let wpnt1 = [xmax, j*stepY];
    let spnt0 = [0,0];
    let spnt1 = [0,0];        
    ct.transform(wpnt0, spnt0);
    ct.transform(wpnt1, spnt1);        
    context.moveTo(Math.floor(spnt0[0]), Math.floor(spnt0[1]));
    context.lineTo(Math.floor(spnt1[0]), Math.floor(spnt1[1]));        
  }
  context.stroke();      
        
} // drawGrid 

function drawAxes(context, canvas, canvasTransform, lineWidth, lineColor){

  let ct = canvasTransform;
  let spt0 = [0,canvas.height];
  let spt1 = [canvas.width, 0];
  let wpt0 = [];
  let wpt1 = [];
        
  ct.invTransform(spt0, wpt0);
  ct.invTransform(spt1, wpt1);
  
  let ymin = wpt0[1];
  let ymax = wpt1[1];
  let xmin = wpt0[0];
  let xmax = wpt1[0];
  
  context.strokeStyle = lineColor;
  context.lineWidth = lineWidth;
  
  context.beginPath();           
  let wpnt0 = [0, ymin];
  let wpnt1 = [0, ymax];
  let spnt0 = [0,0];
  let spnt1 = [0,0];        
  ct.transform(wpnt0, spnt0);
  ct.transform(wpnt1, spnt1);
  
  context.moveTo(Math.floor(spnt0[0]), Math.floor(spnt0[1]));
  context.lineTo(Math.floor(spnt1[0]), Math.floor(spnt1[1]));        

  context.stroke();      

  context.beginPath();           
  wpnt0 = [xmin, 0];
  wpnt1 = [xmax, 0];
  ct.transform(wpnt0, spnt0);
  ct.transform(wpnt1, spnt1);        
  context.moveTo(Math.floor(spnt0[0]), Math.floor(spnt0[1]));
  context.lineTo(Math.floor(spnt1[0]), Math.floor(spnt1[1]));        
  
  context.stroke();      
        
} // drawGrid 


function makePrograms(ctx, shaders, programs){
  
  console.log('buildPrograms(), ctx:', ctx);
  let gl = ctx.gl;
  let ext = ctx.ext;
  console.log('shaders:', shaders);
  
  let res1 = compileShaders(gl, ctx.ext, shaders);
  let res2 = buildPrograms(gl, programs, shaders);
  console.log('compileShaders:', res1, 'buildPrograms:', res2);
  return (res1 && res2);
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
  

export function testDrawing(){
  createTests();
}