// Run in After Effects with a new, empty project. Saves into a new folder under the system temp directory.
(function(){
  var folder = new Folder(Folder.temp.fsName + "/kwv-ae-studio");
  folder.create();
  function log(message){var f = File(folder.fsName+"/ae.txt");f.open("a");f.writeln(message);f.close();}
  try {
    if (!app.project) app.newProject();
    if (app.project.numItems || app.project.file) {log("Existing project, stopped.");return;}
    var c = app.project.items.addComp("Velo 400X - Motion Study",1920,1080,1,8,30);
    c.layers.addSolid([0.025,0.022,0.043],"Midnight",1920,1080,1);
    var ribbon=c.layers.addShape();ribbon.name="Crimson curves";
    for(var i=0;i<48;i++){
      var g=ribbon.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
      var v=g.property("ADBE Vectors Group");
      var p=v.addProperty("ADBE Vector Shape - Group"), shape=new Shape();
      var k=i/47;
      shape.vertices=[[-1140,500-760*k],[-240,-220+730*k],[1100,245-985*k]];
      shape.outTangents=[[620,-950+1250*k],[740,52-570*k],[0,0]];
      shape.inTangents=[[0,0],[-520,-36+400*k],[-640,875-1260*k]];
      shape.closed=false;p.property("ADBE Vector Shape").setValue(shape);
      var st=v.addProperty("ADBE Vector Graphic - Stroke");
      st.property("ADBE Vector Stroke Color").setValue([.38+.62*k,.012+.095*k,.05+.16*k]);
      st.property("ADBE Vector Stroke Width").setValue(2+3*k);
      st.property("ADBE Vector Stroke Opacity").setValue(80);
    }
    ribbon.rotation.setValueAtTime(0,-26);ribbon.rotation.setValueAtTime(8,20);
    function label(txt,size,y,tracking){
      var layer=c.layers.addText(txt),prop=layer.property("Source Text"),t=prop.value;
      t.font="Arial-BoldItalicMT";t.fontSize=size;t.fillColor=[1,1,1];t.tracking=tracking;t.justification=ParagraphJustification.CENTER_JUSTIFY;
      prop.setValue(t);layer.position.setValue([960,y]);return layer;
    }
    var headline=label("MOTION",340,660,-35);
    headline.scale.setValueAtTime(0,[68,68]);headline.scale.setValueAtTime(2,[100,100]);headline.scale.setValueAtTime(8,[114,114]);
    var sub=label("KESHAV WITH VELO     /     400X",30,786,245);
    var adj=c.layers.addSolid([1,1,1],"Adjustment Layer 1",1920,1080,1);adj.adjustmentLayer=true;
    for(i=0;i<12;i++)c.markerProperty.setValueAtTime(i*.5,new MarkerValue("Beat "+(i+1)));
    for(i=1;i<=c.numLayers;i++)c.layer(i).selected=false;
    c.time=2;c.openInViewer();app.project.save(File(folder.fsName+"/Velo Demo.aep"));
    c.saveFrameToPng(2,File(folder.fsName+"/composition.png"));
    log("Rendered from AE "+app.version);
  } catch(e){log(e.toString()+" at "+e.line);}
})();