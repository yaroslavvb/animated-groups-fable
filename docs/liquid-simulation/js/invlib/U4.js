import {
  iDistanceU4
} from './Modules.js';

/**
  set of functions to work in the U4 model 
  
*/
function sigDistanceSP(splane, point){  
    return iDistanceU4(splane, point);
    
}


export const U4 = {
  sigDistanceSP:  sigDistanceSP,
};