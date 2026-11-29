/**
//  responsible for transformation between canvas pixel coordinates and world coordinates 
//  transform is defined via parameters 
//  center zoom 
//  center is point in world coordinates which maps onto canvas center 
//  zoom is scaling factor 


     p01                                    p11
     +---------------------------------------+ 
     |                                       |
     |                                       |
     |                                       |
     |                                       |
     |                                       |
     |                                       |
     |                                       |     
     +---------------------------------------+
     p00                                     p10

// in world coordinates 
p00 = center + [-1, -aspect] * zoom
p10 = center + [ 1, -aspect] * zoom
p11 = center + [ 1,  aspect] * zoom
p01 = center + [-1,  aspect] * zoom

in screen coordinates 
p00 = [0,height]
p10 = [width, height]
p11 = [width, 0]
p01 = [0,0]

*/






import {
  getParam, 
  isDefined
} from './modules.js';


export class CanvasTransform {
	
	constructor(param){
		
    // member variables 
		let canvas = param.canvas;
    let width = getParam(param.width, 100);
		let height = getParam(param.height, 100);

    if(isDefined(canvas)){
      width = canvas.clientWidth;
      height = canvas.clientHeight;
    } 
		
		let center = getParam(param.center, [0,0]);
    let zoom = getParam(param.zoom, 1);
		

    let aspect = height/width;
    let pixelSize = 2./(width*zoom);
    


	
    //
    //  reset transform to default 
    //
    function reset(){
      
      zoom = 1;
      center = [0,0];    
      
    }
  
    function getPixelSize(){
      return pixelSize;
    }
  
    function screen2worldX(x){          
      return (2*x/width - 1)/zoom + center[0];
    }
	
    function screen2worldY(y){
      
      return (-(2*y/height - 1)*aspect)/zoom  + center[1];
    }

    function world2screenX(x){
      return ((x - center[0])*zoom + 1)*width/2;
    }
	
    function world2screenY(y){
      return (1. - (y - center[1])*zoom/aspect)*height/2;
    }
	
    function screen2world(s){
      
      return [screen2worldX(s[0]),screen2worldY(s[1])];
      
    }			

    function world2screen(w){
      return [world2screenX(w[0]),world2screenY(w[1])];
    }


    //
    //  direct transform 
    //  transforms from world into canvas
    //
    function transform(pin, pout){
       pout[0] = world2screenX(pin[0]);
       pout[1] = world2screenY(pin[1]);              
       return pout;
    } 
    
    //
    //  inverse transform 
    //  transforms from canvas to world  
    //
    function invTransform(pin, pout){
       pout[0] = screen2worldX(pin[0]);
       pout[1] = screen2worldY(pin[1]);              
       return pout;      
    }

    function world2screen(pin){
      return transform(pin,[0,0]);
    }

    function screen2world(pin){
      return invTransform(pin, [0,0]);
    }

    
		return {
      reset: reset,
      getPixelSize: getPixelSize,
      transform: transform,
      invTransform: invTransform,
      world2screen: world2screen,
      screen2world: screen2world,
      
    }
	} // constructor 
	
} // class CanvasTransform
