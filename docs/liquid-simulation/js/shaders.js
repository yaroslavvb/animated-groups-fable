import {
  compileShader,
  Program, 
  isDefined, 
} from './modules.js';


export function compileShaders(gl, ext, shaders){
  
  console.log('compileShaders()');
  let success = true;
  for(const prop in shaders){    
    let sh = shaders[prop];
    if(sh.type != ST_NONE) {
      let gltype =  (sh.type == ST_VERT)? gl.VERTEX_SHADER: gl.FRAGMENT_SHADER;
      if(isDefined(sh.txt)){
        sh.shader = compileShader(gl, gltype, sh.txt, sh.opt, sh.url);
        if(sh.shader == null)
          success = false;
      } else {
          console.error('shader source undefined:',prop)
          success = false;        
      }
    }
  }
  console.log('compileShaders() success: ', success);
  return success;
  
}

export function buildPrograms(gl, programs, shaders){
  
  console.log('buildPrograms()');
  let success = true;
  for(const prop in programs){    
    let prg = programs[prop];
    try {
      let vs = shaders[prg.vsName].shader;
      let fs = shaders[prg.fsName].shader;      
      if(vs != null && fs != null) {
        console.log('building program: ', prop, ' from: ',  vs, ' and ', fs);      
        prg.program = new Program(gl, vs, fs);
      } else {
        console.log('building program: ', prop, ' from: ',  vs, ' and ', fs, ' bad shader!'); 
        success = false;
      }
    } catch(ex){
      console.error('error building program:', prop);
      success = false;
    }
  }
  console.log('buildPrograms() success:', success);
  return success;
  
}


export const 
  ST_VERT = 0,
  ST_FRAG = 1,
  ST_NONE = 2;
  

