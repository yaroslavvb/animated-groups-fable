import {
  
  isDefined, 
  getParam,
  objectToString,

  isEpsilonEqualU4
} from './Modules.js';


/**
  stores non equal iPoints 
*/
export class SpatialHashMap {
	
  /**
    options.maxSize - maximal point count to store 
    options.epsilon - tolerance to consider points equal 
    
  */
	constructor(options){
		this.array = [];
		this.map = {};
		this.epsilon = getParam(options.epsilon, 1.e-5);
		// prevent too many points 
		this.MAX_SIZE = getParam(options.maxSize, 5000) | 0;
	}

  /**
    add new point to the map 
  */
	add(pnt){
		//console.log('SpatialHashMap.add()', objectToString(pnt));
		var arr = this.array;
		if(arr.length >= this.MAX_SIZE) 
			return false;
		
		var hash = this.getHash(pnt);
    
		var bucket = this.map[hash];
		if(isDefined(bucket)){
			// check if the point is in the bucket
			for(var i = 0; i < bucket.length; i++){
				if(isEpsilonEqualU4(arr[bucket[i]], pnt, this.epsilon)){
					return true;
				}
			}
			// new point 
			bucket.push(arr.length);
			arr.push(pnt);	
			return true;			
		} else {
			//console.log("new bucket", splaneToString(pnt,2));	
			bucket = [arr.length];
			this.map[hash] = bucket;
			arr.push(pnt);	
			return true;
		}
		
		//for(var i = 0; i < arr.length; i++){
		//	if(isEpsilionEqual(arr[i], pnt, this.epsilon))
		//		return true;
		//}
		//arr.push(pnt);	
		
		return true;
	}
  
  /**
    return index of stored point (or -1) if the pont does not exists 
  */
	getIndex(pnt){

		var arr = this.array;
		var hash = this.getHash(pnt);
		var bucket = this.map[hash];
		if(isDefined(bucket)){
			// check for the existing point in the bucket
			for(var i = 0; i < bucket.length; i++){
				if(isEpsilonEqualU4(arr[bucket[i]], pnt, this.epsilon)){
					return bucket[i];
				}
			}
    } else {
      return -1;
    }
  }
  
  /**
    return point at given index 
  */
	get(index){
		return this.array[index];
	}
	
	size(){
		return this.array.length;
	}
	
	getArray(){
		return this.array;
	}	
	
	getHash(p){
		var v = p.v;
		return (1000*(1.234665 * v[0] + 2.345446*v[1] + 3.425545*v[2] + 4.588678*v[3])) | 0;
	}
}
