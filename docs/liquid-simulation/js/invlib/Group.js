
import {
  isDefined,
  getParam, 
  GroupUtils,
  iPoint, 
  objectToString,
  ITransform,
  U4, 
} from './Modules.js';


const DEBUG = true;

const DEFAULT_POINT = iPoint([0,1, 0.2, 0.3, 0.01]);

export class Group {
  
  // this.fundDomain - array of splanes bounding fundamental domain 
  // this.revTransforms  - array of reverse transforms which map tiles of the first crown to the fundamental domain 
  // this.transforms - array or direct tranforms 
  
  constructor(arg){
    
    if(isDefined(arg.s)){
      
      this.fundDomain = arg.s;
      
    }
    
    if(isDefined(arg.t)){
      // old style group initialization - gives the reverse mappings       
      this.revTransforms = arg.t;
      // direct transforms are inverse 
      this.transforms = GroupUtils.makeInverseTransforms(this.revTransforms);      
      //this.itransforms = GroupUtils.makeInverseTransforms(this.revITransforms); 
      
    }
    
    this.init();
    
  }
  
  //
  //  initialize incomplete data members 
  //
  init(){
    
    if(!isDefined(this.transforms)){
      //
      // reflection group, create default transforms 
      //
      this.revTransforms = GroupUtils.makeReflections(this.fundDomain);
      this.transforms = this.revTransforms;
    }
    
    let names = this.getGenNames();
    
    if(false) names.forEach((n, i) => console.log('gen['+i+']='+n));      
         
    // give name to each side 
    let fd = this.fundDomain;
    let trans = this.transforms;
    let rtrans = this.revTransforms;
    let tmap = {};
    this.genMap = tmap;
    
    for(var i = 0; i < fd.length; i++){
      let word = names[i];
      let tran = trans[i];
      let rtran = rtrans[i];      
      //if(DEBUG)console.log('word:', word);
      if(!isDefined(tran.word))tran.word = word; 
      if(!isDefined(rtran.word))rtran.word = GroupUtils.getInverseWord(word); 
      tmap[tran.word]  = tran;
      tmap[rtran.word]  = rtran;     
    }
    
    this.revITransforms = GroupUtils.trans2itrans(rtrans);
    
    
  } // init()
  
  
  /**
    return the sides of the fundamental domain 
  */
  getFundDomain(){
    if(false)console.log(this.constructor.name + '.getFundDomain():' + objectToString(this.fundDomain));
    return this.fundDomain;
    
  }
  
  /**
    return transforms which maps domain -> cells
  */
  getTransforms(){
    
    return this.transforms;
    
  }
   
  /**
    return transforms which maps cell -> domain 
  */
  getReverseTransforms(){
    
    return this.revTransforms;
    
  }

  getReverseITransforms(){
    
    return this.revITransforms;
    
  }
    
  getGenNames(){
    
    if(isDefined(this.genNames)) {
      return this.genNames;
    }
    this.genNames = GroupUtils.makeCanonicalGenNames(this);
    return this.genNames;
  }
  
  /**
    return transform corresponding to the given word in generators 
  */
  word2trans(word){
     return GroupUtils.word2trans(this.genMap, word);
  }
  
  /**
    
  */
  makeReverseTransforms(params){
    
    return GroupUtils.makeTransforms(this.getReverseTransforms(), params);
    
  }
  
  
  /**
    maps point into Fundametal Domain using sequence or reverse pairing transforms 
    param.pnt iPoint to map, default iPoint([0.1, 0.2, 0.3, 0]) 
    param.maxIterations - maximal number or iteraitons to use, default 20
  */
  toFundDomain(params){
    
    let pnt = getParam(params.pnt, DEFAULT_POINT);
    const maxIterations = getParam(params.maxIterations, 20);
    
    
    const trs = getParam(params.pairingTransforms, this.getReverseITransforms());
    const fd = getParam(params.fundDomain, this.getFundDomain());
    
    
    // start with identity 
    let totalTrans = new ITransform();
    //console.log('totalTrans:' + objectToString(totalTrans));
    let inDomain = false;
    
    for(let k = 0;  k < maxIterations; k++){
      
      let found = false;
      for(let i = 0; i < fd.length; i++){
        
          if(U4.sigDistanceSP(fd[i], pnt) > 0) {
            // point is outside of that side 
            let tr = trs[i];
            pnt = tr.transform(pnt);
            totalTrans.concat(tr);
            found = true;
            break;
          }
      }
      if(!found){
        // no wrong sides were found, we are in the fund domain 
        inDomain = true;
        break;
      }
    } // for(let k = 0;  k < maxIterations; k++){
    
    //console.log('Group.toFundDomain(params) found word: ', totalTrans.getWord());
  return {
          inDomain:inDomain, 
          transform:totalTrans,
          pnt:pnt,
          word: totalTrans.getWord(),
          };    
  }
  
  
} // class Group 