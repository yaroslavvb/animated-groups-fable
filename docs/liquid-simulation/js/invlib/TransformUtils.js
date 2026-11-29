import {
  ITransform 
} from './Modules.js'

function isIdentity(transform){
  
  if(transform instanceof ITransform) 
    return transform.isIdentity();
  else 
    return (transform.length == 0)
}

export const TransformUtils = {
  isIdentity: isIdentity,  
}
