export const stations = [
  { id: "all", label: "All", x: 0 },
  { id: "cook", label: "Kitchen", x: -10 },
  { id: "read", label: "Library", x: -4.8 },
  { id: "nap", label: "Nap nook", x: .15 },
  { id: "code", label: "Code lab", x: 4.8 },
  { id: "garden", label: "Garden", x: 10.15 },
];

const t = Math.PI * 2;
const peach = "f0a47f";
const mint = "a8e0bc";
const amber = "ffd89c";
const oak = "906348";

function planter(box, x, y, z, size, color, seed) {
  box(x,y+.16*size,z,.53*size,.32*size,.53*size,"835d4e");
  box(x,y+.34*size,z,.6*size,.1*size,.6*size,"ba876b");
  box(x,y+.39*size,z,.46*size,.03*size,.46*size,"54432f");
  box(x,y+.60*size,z,.08*size,.49*size,.08*size,"708354");
  for(let i=0;i<5;i++){
    const a = (i / 5) * t + seed;
    box(x+Math.cos(a)*.25*size,y+(.71+i*.075)*size,z+Math.sin(a)*.25*size,.35*size,.13*size,.25*size,
      i%2?color:"9db684",a);
  }
}

function cabinet(box, x, z, width, height, front, top) {
  box(x,.21+height/2,z,width,height,1.04,front);
  box(x,.25+height,z,width+.12,.13,1.14,top);
  for (let i=-1; i<=1; i++) {
    box(x+i*width/3,.42+height*.43,z+.53,width*.27,height*.54,.036,front);
    box(x+i*width/3,.51+height*.43,z+.57,.19,.047,.047,top);
  }
}
function warmWindow(box,x,z,width,height,accent) {
  box(x,height/2,z,width,height,.30,"4a3632");
  box(x,height*.5,z+.16,width*.80,height*.76,.031,accent);
  box(x,height*.5,z+.19,width*.79,height*.73,.025,"586061");
  box(x,height*.15,z+.21,width*.88,.11,.18,"8b6859");
  for (let i=-1;i<=1;i++){
    box(x+i*width*.26,height*.56,z+.22,.065,height*.68,.032,"ab8068");
    box(x+i*width*.17,height*.39,z+.21,width*.11,height*.25,.028,"6d7475");
    box(x+i*width*.17,height*.47,z+.24,width*.055,.14,.014,"c6ad79");
  }
  box(x,height*.56,z+.22,width*.78,.069,.032,"ab8068");
  box(x,height*.88,z+.18,width*.89,.10,.12,accent);
}
function monitor(box,x,z, top, large=false){
  const width=large?1.90:1.37, height=large?1.10:.84;
  box(x,top+.15,z,.40,.27,.25,"545366");
  box(x,top+.36+height/2,z,width,height,.16,"8c91a9");
  box(x,top+.36+height/2,z+.084,width-.13,height-.13,.025,"273a49");
  box(x,top+.29,z+.092,width-.08,.08,.035,"9fa5b8");
  box(x+.25,top+.29,z+.115,.07,.031,.012,mint);
  box(x,top+.05,z+.63,1.06,.065,.36,"454956");
  for(let k=0;k<8;k++)box(x-.43+k*.12,top+.092,z+.64,.076,.016,.118,"b7b9c7");
}

export function buildWorkshop(Mesh) {
  const grid=new Mesh(), terrace=new Mesh(), tiles=new Mesh(), props=new Mesh();
  for(let i=-34;i<=34;i+=2){
    grid.box(i,-.88,0,.017,.011,35,"302b32");
    grid.box(0,-.876,i/2,68,.011,.017,"302b32");
  }
  terrace.box(0,-.48,.3,29.4,.65,12.1,"32272b");
  terrace.box(0,-.13,.3,29.15,.18,11.92,"9d6550");
  terrace.box(0,.04,.3,28.96,.20,11.74,"58403a");
  terrace.box(0,-.21,.3,29.30,.042,12,"684742");
  terrace.box(0,-.53,6.36,29.34,.095,.035,"af725a");

  const floor=tiles.box.bind(tiles);
  const box=props.box.bind(props);
  for (let x=-14;x<=14;x++) {
    floor(x,.143,.3,.028,.006,11.7,"49353a");
    if(x%2===0)floor(x,.148,5.69,.72,.014,.10,"bb8664");
  }
  for(let z=-5;z<=5;z++)floor(0,.144,z,28.8,.005,.027,"49353a");
  for(const [x,z,w,d,color,edge] of [
    [-10.6,0,6.5,5.8,"ad7058","d5a17b"],
    [-5.1,1.54,4.1,4.6,"675978","8d7995"],
    [.15,3.1,4.65,3.4,"8c596d","b48090"],
    [5.03,.74,4.73,5.3,"405b70","6d91a4"],
    [10.57,1.25,5.30,5.5,"65734e","92ab71"],
  ]){
    floor(x,.159,z,w,.032,d,edge);
    floor(x,.181,z,w-.18,.027,d-.18,color);
    for(let i=-2;i<=2;i++){
      floor(x+i*w*.15,.2,z+d*.40,.078,.008,.073,edge);
    }
  }

  // Tall shelves and lit windows dress the edges of the scene while the headline stays clear.
  warmWindow(box,-12.45,-3.91,3.36,3.84,"df9774");
  warmWindow(box,12.35,-3.67,3.45,3.97,"9cb38d");
  for(const [x,direction] of [[-13.45,-1],[13.45,1]]){
    box(x,.32,-4.7,.42,.53,.45,"59413b");
    box(x,1.57,-4.7,.16,2.75,.19,"8a6154");
    box(x+direction*.28,2.8,-4.7,.62,.12,.42,"b58b62");
    box(x+direction*.50,2.55,-4.7,.38,.44,.4,"ffc58c");
    box(x+direction*.50,2.28,-4.7,.47,.105,.47,"7d5b54");
  }

  // Kitchen: tiled backsplash, copper cookware and a bright enamel stove.
  for(let row=0;row<3;row++)for(let col=0;col<10;col++){
    box(-12.19+col*.365,1.03+row*.29,-1.89,.34,.26,.09,(row+col)%2?"9f6658":"c28568");
  }
  cabinet(box,-10.57,-1.24,3.98,.74,"87606a","dfae92");
  cabinet(box,-9.6,.64,1.56,.65,"b8634d","e3bfac");
  box(-9.59,.98,.57,1.36,.14,.87,"47434a");
  for(const x of [-9.9,-9.33])box(x,1.059,.60,.37,.027,.39,"bb6d51");
  box(-9.61,1.19,.53,.67,.24,.66,"ba7352");
  box(-9.61,1.328,.53,.58,.04,.57,"7b3d38");
  box(-9.61,1.355,.53,.45,.027,.44,"ecad65");
  for(const x of [-10.02,-9.2])box(x,1.24,.54,.24,.052,.13,"d38b67");
  box(-11.53,2.1,-1.77,2.26,.13,.34,oak);
  for(const [i,color] of ["d18b6d","d5a65f","c7af7b","81565d"].entries()){
    box(-12.35+i*.43,2.3,-1.66,.31,.27,.28,color);
    box(-12.35+i*.43,2.455,-1.66,.32,.052,.30,"eed6ab");
  }
  box(-12.24,.52,1.61,.54,.63,.50,"db9a72");
  box(-12.24,.855,1.61,.76,.13,.77,"e4b49b");
  for(let i=0;i<5;i++)box(-11.83+i*.15,.95,-.77,.1,.12,.11,i%2?"d3b66f":"76915b");

  // Library: bookcases, an open book and a cone of warm lamp light.
  box(-5.18,1.34,-.46,3.45,2.27,.48,"6b4c53");
  for(let row=0;row<3;row++){
    box(-5.18,.40+row*.74,-.22,3.50,.10,.54,"b08073");
    for(let k=0;k<10;k++){
      const h=.26+((k*7+row)%5)*.064;
      box(-6.62+k*.31,.46+row*.74+h/2,-.11,.235,h,.32,
        ["b47c8f","cb9a65","8fa382","7c8ca8","c1a9ab"][(k+row*2)%5]);
      box(-6.62+k*.31,.56+row*.74,-.272,.20,.026,.02,"d3b497");
    }
  }
  box(-4.69,.39,2.45,1.75,.34,1.34,"a07283");
  box(-4.69,.58,2.45,1.65,.095,1.19,"b88eab");
  box(-3.83,.51,2.76,.88,.23,.67,"916d7d");
  box(-3.83,.645,2.76,.93,.049,.71,"dbc7af");
  box(-3.83,.682,2.76,.024,.049,.70,"754b60");
  for(const side of [-1,1])for(let line=0;line<4;line++){
    box(-3.83+side*.222,.676,2.56+line*.112,.32,.014,.014,"9a7c70");
  }
  box(-6.46,.39,2.41,.56,.20,.55,"7e626b");
  box(-6.46,1.12,2.41,.077,1.41,.077,"ba966f");
  box(-6.46,1.87,2.41,.69,.40,.69,"dca875");
  box(-6.46,1.64,2.41,.76,.054,.76,amber);

  // Nap nook: a low daybed between the two noisy rooms.
  box(.17,.405,3.17,3.26,.40,1.63,"764b59");
  box(.17,.645,3.18,3.34,.14,1.68,"c18193");
  box(.62,.74,3.20,1.98,.10,1.39,"dda9aa");
  box(-.87,.82,3.16,.91,.25,.94,"f4c2a9");
  box(.19,1.03,2.44,3.32,.72,.22,"96576c");
  for(let i=-3;i<=3;i++)box(.19+i*.44,1.26,2.56,.18,.11,.025,"c47e92");
  planter(box,-1.91,.21,3.65,.70,"9aa778",.2);

  // Coding desks: glass, keys, seats and a small server rack.
  for(const [x,z,i] of [[4.4,.18,0],[6.54,-.52,1]]){
    cabinet(box,x,z,2.03,.69,"375366","839aa6");
    monitor(box,x,z-.20,.995,i===0);
    box(x,.38,z+1.14,.49,.29,.49,"46677b");
    box(x,.58,z+1.14,.69,.18,.65,"7686a2");
  }
  box(3.17,.85,-.99,.76,1.43,.75,"395264");
  for(let i=0;i<5;i++){
    box(3.17,.33+i*.234,-.606,.64,.16,.025,"547487");
    box(3.36,.33+i*.234,-.581,.05,.064,.018,i%2?mint:"81b9dc");
  }
  planter(box,7.08,.21,-2.48,.86,"acd182",1.4);

  // Garden: glasshouse frame, planting bench, leaves and flowers.
  box(10.51,.72,.38,3.38,.91,1.43,"6d6951");
  box(10.51,1.18,.38,3.52,.15,1.49,"a2b075");
  for(let col=0;col<6;col++){
    planter(box,9.12+col*.54,1.24,.30,.55+(col%2)*.16,col%2?"bfd27e":"82af8b",col);
  }
  for(const x of [8.88,12.14]){
    box(x,1.78,-.49,.13,3.18,.13,"839a77");
    box(x,.74,1.12,.11,1.08,.12,"6f936e");
  }
  box(10.51,3.38,-.49,3.40,.14,.14,"a6be88");
  box(10.51,2.65,-.51,3.32,.083,.086,"879969");
  for(let i=0;i<5;i++)box(9.23+i*.64,2.38,-.56,.043,1.67,.046,"6b8b69");
  for(const [x,z,s] of [[12.27,2.55,1.39],[8.97,2.69,.9],[11.42,3.49,.79],[12.48,4.3,1.11]]){
    planter(box,x,.205,z,s,"a3c38a",x);
  }

  // Scattered low details finish the front edge without covering the cats.
  for(const x of [-13.4,-8,-2.8,3.2,7.5,13.15]){
    box(x,.27,5.21,.38,.23,.36,"82584a");
    box(x,.49,5.21,.15,.25,.15,"ffc18c");
    box(x,.64,5.21,.23,.055,.23,"ffd6a7");
  }
  for(const x of [-.40,.40])for(const z of [5.22,5.68]){
    floor(x,.152,z,.62,.033,.29,peach);
  }
  return { floor:[grid,terrace,tiles], props };
}

export function animateActivities(mesh, time, cat, coats) {
  const box=mesh.box.bind(mesh);
  const stir = Math.sin(time*4)*.08;
  cat(mesh,-10.58,.20,1.25,-.59,1.46,coats[0],time*5,time,{pose:"work",hat:true,paw:stir});
  // Copper ladle and curling steam above the pot.
  box(-10.00+stir,1.27,1.10,.12,.43,.11,"d2a167");
  box(-9.94+stir,1.52,1.09,.18,.12,.13,"eed0a4");
  for(let i=0;i<5;i++){
    const rise=(time*.62+i*.21)%1;
    const size=.15+rise*.20;
    box(-9.61+Math.sin(rise*7+i)*.17,1.43+rise*1.19,.53+rise*.14,
      size,size*.76,size*.88,["e7bfa1","c79379","a77971"][Math.min(2,Math.floor(rise*3))]);
  }

  cat(mesh,-4.90,.65,2.43,.24,1.29,coats[2],time,time+1,{pose:"work",paw:Math.sin(time*1.4)*.035});
  const page=Math.max(0,Math.sin(time*1.18))**12;
  box(-3.83-page*.15,.71+page*.23,2.76,.035+(.33*(1-page)),.04+page*.37,.62,"fbebcc");

  cat(mesh,-.04,.72,3.22,0,1.37,coats[4],time,time,{pose:"nap"});
  for(let i=0;i<2;i++){
    const rise=(time*.45+i*.49)%1;
    const y=1.25+rise*.96,z=3.15-rise*.22,x=.61+rise*.30;
    const scale=.72+rise*.27;
    box(x,y+.135*scale,z,.23*scale,.037,.026,"eab1bd");
    box(x+.03*scale,y+.088*scale,z,.056*scale,.055*scale,.025,"eab1bd");
    box(x,y+.043*scale,z,.05*scale,.055*scale,.025,"eab1bd");
    box(x-.04*scale,y-.01*scale,z,.052*scale,.055*scale,.025,"eab1bd");
    box(x,y-.05*scale,z,.23*scale,.037,.026,"eab1bd");
  }

  for(const [x,z,i] of [[4.40,.18,0],[6.54,-.52,1]]){
    cat(mesh,x-.28,.64,z+.98,-1.08,1.13,coats[3+i],time*8,time+i,{pose:"work",paw:Math.sin(time*11+i)*.07});
    for(let row=0;row<4;row++){
      const width=[.98,.58,.76,.44][(row+Math.floor(time*1.6+i))%4];
      box(x-.62+width/2,1.91-row*.16,z-.092,width,.039,.013,[mint,"81b9dc",peach,"d5aeda"][row]);
    }
  }

  cat(mesh,9.78,.20,1.87,-.60,1.33,coats[5],time*4,time,{pose:"work",paw:Math.sin(time*3)*.065});
  const waterAngle=Math.sin(time*2)*.06;
  box(10.38,1.05+waterAngle,1.54,.38,.32,.28,"679cab");
  box(10.62,1.06,1.52,.29,.07,.07,"8bbaca");
  box(10.26,1.25,1.55,.21,.047,.13,"8bbaca");
  for(let i=0;i<5;i++){
    const fall=(time*.79+i*.2)%1;
    box(10.73+fall*.26,1.01-fall*.73,1.51+fall*.08,.055,.092,.055,"b5d5d3");
  }
}
