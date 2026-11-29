import {
  H4toU4,
  U4toH4,
  iReflectH4,
  isDefined,
  GroupUtils, 
} from './Modules.js';


/**

  represent inversive transform presented as an array of reflections (splanes) 
  
*/
export class ITransform {
  
  constructor(reflections, word){
    
    if(isDefined(reflections)){
      this.ref = reflections;
    } else {
      this.ref = [];
    }    
    if(isDefined(word )){
      this.word = word;
    } else {
      this.word = '';
    }
  }

  /**
    return word associated with theis transform 
  */
  getWord(){
    return this.word;
  }

  //
  //  
  //
  getCopy(){
    return new ITransform(this.ref.slice(), this.word);
  }
  
  /**
    concatenates this transform with another one 
  */
  concat(trans){
    
    this.ref = this.ref.concat(trans.ref);
    if(isDefined(trans.word))
      this.word = this.word + trans.word;
    
  }

  /**
    transform splane in U4
  */
  transform(p){
    
    let tp = U4toH4(p);
    // work in H4 representation 
    let ref = this.ref;
    for(let i = 0; i < ref.length; i++){    
      tp = iReflectH4(U4toH4(ref[i]), tp);
    }
    return H4toU4(tp);
  }

  /**
    inverse transform splane in U4
  */
  inverseTransform(p){
    
    var tp = U4toH4(p);
    // work in H4 representation 
    const ref = this.ref;
    for(var i = ref.length-1; i >= 0; i--){    
      tp = iReflectH4(U4toH4(ref[i]), tp);
    }
    return H4toU4(tp);
    
  }
    
  //
  // TODO make sure the transform is not identity even if it has non zero reflections count 
  //
  isIdentity(){
    
    return (this.ref.length == 0);    
  }
  
  /**
    return reflections of this transform 
  */
  getRef(){
    return this.ref;
  }
  
  /**
    return inverse transform for this transform 
  */
  getInverse(){
    
    return new ITransform(GroupUtils.makeInverseTransform(this.ref), GroupUtils.getInverseWord(this.word));
    
  }
  
} // class  ITransform

