
export function getTextureScale (texture, width, height) {
    return {
        x: width / texture.width,
        y: height / texture.height
    };
}

export function scaleByPixelRatio (input) {
    let pixelRatio = window.devicePixelRatio || 1;
    return Math.floor(input * pixelRatio);
}

export function hashCode (s) {
    if (s.length == 0) return 0;
    let hash = 0;
    for (let i = 0; i < s.length; i++) {
        hash = (hash << 5) - hash + s.charCodeAt(i);
        hash |= 0; // Convert to 32bit integer
    }
    return hash;
};


export function wrap (value, min, max) {
    let range = max - min;
    if (range == 0) return min;
    return (value - min) % range + min;
}

export function normalizeColor (input) {
    let output = {
        r: input.r / 255,
        g: input.g / 255,
        b: input.b / 255
    };
    return output;
}

export function HSVtoRGB (h, s, v) {
    let r, g, b, i, f, p, q, t;
    i = Math.floor(h * 6);
    f = h * 6 - i;
    p = v * (1 - s);
    q = v * (1 - f * s);
    t = v * (1 - (1 - f) * s);

    switch (i % 6) {
        case 0: r = v, g = t, b = p; break;
        case 1: r = q, g = v, b = p; break;
        case 2: r = p, g = v, b = t; break;
        case 3: r = p, g = q, b = v; break;
        case 4: r = t, g = p, b = v; break;
        case 5: r = v, g = p, b = q; break;
    }

    return {
        r,
        g,
        b
    };
}

export function hexToColor(h) {
  let r = 0, g = 0, b = 0, a = 1;

  // 3 digits
  if (h.length == 4) {
    r = "0x" + h[1] + h[1];
    g = "0x" + h[2] + h[2];
    b = "0x" + h[3] + h[3];

  // 6 digits
  } else if (h.length == 7) {
    r = "0x" + h[1] + h[2];
    g = "0x" + h[3] + h[4];
    b = "0x" + h[5] + h[6];
    
  } else if (h.length == 5) {
    
    r = "0x" + h[1] + h[1];
    g = "0x" + h[2] + h[2];
    b = "0x" + h[3] + h[3];
    a = "0x" + h[4] + h[4];
    
  } else if (h.length == 9) {
    r = "0x" + h[1] + h[2];
    g = "0x" + h[3] + h[4];
    b = "0x" + h[5] + h[6];
    a = "0x" + h[7] + h[8];
  }
  
  return { r:r/255, g: g/255, b: b/255, a: a/255};
  
}

export function generateColor () {
    let c = HSVtoRGB(Math.random(), 1, Math.random());
    //c.r *= 0.15;
    //c.g *= 0.15;
    //c.b *= 0.15;
    return c;
}


export function correctDeltaX (canvas, delta) {
    let aspectRatio = canvas.width / canvas.height;
    if (aspectRatio < 1) delta *= aspectRatio;
    return delta;
}

export function correctDeltaY (canvas, delta) {
    let aspectRatio = canvas.width / canvas.height;
    if (aspectRatio > 1) delta /= aspectRatio;
    return delta;
}



export function updatePointerDownData (canvas, pointer, id, posX, posY) {
    pointer.id = id;
    pointer.down = true;
    pointer.moved = false;
    pointer.texcoordX = posX / canvas.width;
    pointer.texcoordY = 1.0 - posY / canvas.height;
    pointer.prevTexcoordX = pointer.texcoordX;
    pointer.prevTexcoordY = pointer.texcoordY;
    pointer.deltaX = 0;
    pointer.deltaY = 0;
    pointer.color = generateColor();
}

export function updatePointerMoveData (canvas, pointer, posX, posY) {
    pointer.prevTexcoordX = pointer.texcoordX;
    pointer.prevTexcoordY = pointer.texcoordY;
    pointer.texcoordX = posX / canvas.width;
    pointer.texcoordY = 1.0 - posY / canvas.height;
    pointer.deltaX = correctDeltaX(canvas, pointer.texcoordX - pointer.prevTexcoordX);
    pointer.deltaY = correctDeltaY(canvas, pointer.texcoordY - pointer.prevTexcoordY);
    pointer.moved = Math.abs(pointer.deltaX) > 0 || Math.abs(pointer.deltaY) > 0;
}

export function updatePointerUpData (canvas, pointer) {
    pointer.down = false;
}

export function correctRadius (canvas, radius) {
    let aspectRatio = canvas.width / canvas.height;
    if (aspectRatio > 1)
        radius *= aspectRatio;
    return radius;
}

export function resizeCanvas (canvas) {
    let width = scaleByPixelRatio(canvas.clientWidth);
    let height = scaleByPixelRatio(canvas.clientHeight);
    if (canvas.width != width || canvas.height != height) {
        canvas.width = width;
        canvas.height = height;
        return true;
    }
    return false;
}

export function clamp01 (input) {
    return Math.min(Math.max(input, 0), 1);
}

export function normalizeTexture (texture, width, height) {
    let result = new Uint8Array(texture.length);
    let id = 0;
    for (let i = height - 1; i >= 0; i--) {
        for (let j = 0; j < width; j++) {
            let nid = i * width * 4 + j * 4;
            result[nid + 0] = clamp01(texture[id + 0]) * 255;
            result[nid + 1] = clamp01(texture[id + 1]) * 255;
            result[nid + 2] = clamp01(texture[id + 2]) * 255;
            result[nid + 3] = clamp01(texture[id + 3]) * 255;
            id += 4;
        }
    }
    return result;
}

export function textureToCanvas (texture, width, height) {
    let captureCanvas = document.createElement('canvas');
    let ctx = captureCanvas.getContext('2d');
    captureCanvas.width = width;
    captureCanvas.height = height;

    let imageData = ctx.createImageData(width, height);
    imageData.data.set(texture);
    ctx.putImageData(imageData, 0, 0);

    return captureCanvas;
}

export function downloadURI (filename, uri) {
    let link = document.createElement('a');
    link.download = filename;
    link.href = uri;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

//
//  convenient check if variable is defined 
//
export function isDefined(p){
	return (p != null && p !== undefined);
}


//
//  return value if value is defined
//  return defaultValue otherwise 
//
export function getParam(value, defaultValue){
	
	if(isDefined(value)) 
		return value;
	else 
		return defaultValue;
}


/**
   asynchronously fetch a list of text files 
*/
export function fetchTextFiles(files, cbSuccess, cbFailure){
  
  function onSuccess(response){
    
    if(response.ok) {
      //console.log('success:', response.url);
      return response.text();
    } else {
      throw 'failed to fetch: ' + response.url;
    }
    
  }
    
  let proms = [];
  for(const prop in files){    
    let file = files[prop]; 
    if(!isDefined(file.txt)){
      console.log('fetching: ', file.url);
      let prom = fetch(new Request(file.url)).
                      then(onSuccess).
                      then(txt => {file.txt = txt; 
                           return txt;});//.catch(onError);
      proms.push(prom);    
    }
  }
  
  Promise.all(proms).then(cbSuccess, cbFailure);
    
} // function fetchTextFiles


export function pointerPrototype () {
    this.id = -1;
    this.texcoordX = 0;
    this.texcoordY = 0;
    this.prevTexcoordX = 0;
    this.prevTexcoordY = 0;
    this.deltaX = 0;
    this.deltaY = 0;
    this.down = false;
    this.moved = false;
    this.color = [30, 0, 300];
}


export function objectToString(object, forMathematicaQ=false,prec = 4){
	// we'll assume we are only dealing with arrays, objects, NaN, null, undefined, number, boolean
  if(!isDefined(object))
    return 'undefined';
  
	let out="";
	let cnt = 0;
	var C="{",D="}"; 
	var type = typeof object;
	if (object == null){type = "null"}
	if (Array.isArray(object)){
    type = "array";
    if(!forMathematicaQ){
      C="[";
      D="]";
    }
	}
	//if (isDefined(object.constructor)){type = object.constructor;}
	switch(type){
		//default:   return object.constructor + object.toString(forMathematicaQ,prec); break;
		case "boolean": if(forMathematicaQ){if(object){return "True"}else {return "False"}; break;}
			else{if(object){return "T"}else {return "F"}}; break;
		case "number": 
			if (isNaN(object)){return "NaN";}
			else if(Number.isInteger(object)){return object.toString();}
			else{return object.toFixed(prec)}; break;
		case "undefined": return "undefined"; break;
		case "null": return "null"; break;
		case "string": return object; break;
		case "array":
			out=C;
      cnt=0;
			object.forEach(function(element){cnt++; out+=objectToString(element,forMathematicaQ,prec)+","})
			if(cnt>0){out=out.slice(0,-1);}
			out+=D;
			return out; break;
		case "object": 
      if(isDefined(object.constructor))out += object.constructor.name;
      out += C;
			Object.keys(object).forEach(function(key){
				cnt++; if(forMathematicaQ){
					out+=C+objectToString(key,forMathematicaQ,prec)+","+objectToString(object[key],forMathematicaQ,prec)+D+",";
				} 
				else 
					{out+=objectToString(key,forMathematicaQ,prec)+":"+objectToString(object[key],forMathematicaQ,prec)+","}
			})
			if(cnt>0){out=out.slice(0,-1);}
			out+=D;
			return out; break;
	}
}

export function arrayToString(array,forMathematicaQ=false, prec=4){
	var out="";
    var C,D; if(forMathematicaQ){C="{"; D="}";} else {C="[";D="]";}
	if (typeof array === "boolean"){
		if(forMathematicaQ){if(array){out+="True"}else{out+="False"}}
		else{if(array){out+="true"}else{out+="false"}}
	}
	else if(Array.isArray(array)){
    	out=C;
    	var cnt = 0;
		array.forEach(function(element){cnt++;out+=arrayToString(element,forMathematicaQ)+","})
		if(cnt>0){out = out.slice(0,-1);}
    	out+=D}
	else if(isNaN(array))
    	{out+=array.toString()}
    else if(Number.isInteger(array))
        {out+=array.toString()}
    else {out+=array.toFixed(prec)}
	return out
}


//
// convert float array into a string with given precision, with line breaks
//
export function iArrayToString(f, precision){
	var s = "[";
	var slen = 80;
	for(var i = 0; i < f.length; i++){
		s += f[i].toFixed(precision);
		if(i < f.length-1) s += ", ";
		if(s.length - slen > 80){ 
			s += "\n";
			slen += s.length;
		}
	}
	s += "]";
	return s;
}


