#version 330
// All skin vertices belong to the same connected surface across the shoulders.
in vec3 p1, p2, n1, n2;
in vec4 binding;
in vec4 weight0,weight1,weight2,weight3,weight4,weight5;
uniform mat4 bone[10];
uniform mat4 camera;
uniform mat3 orient;
uniform vec3 spine;
uniform vec4 reach;
uniform vec4 flex;
uniform int target;
out vec3 local,n,base;
out float shine,activity;
flat out int region,kind;

vec3 deform(vec3 p,int joint) {
    if(joint==0){
        float a=clamp((p.z-94.0)/50.0,0.,1.)*3.141593;
        float t=sin(a)*sin(a);
        p.xy*=mix(1.,spine.y,t);
        p.y+=t*spine.x;
        float angle=spine.z*(1.-smoothstep(97.,140.,p.z));
        p.xy=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xy;
        // The axillary fold and scapula travel with elevation of each arm.
        vec2 arm=p.x<0.?reach.xy:reach.zw;
        float wing=smoothstep(3.,21.,abs(p.x))*smoothstep(114.,141.,p.z)*(1.-smoothstep(148.,155.,p.z));
        p.z+=wing*arm.x*2.35;
        p.y+=wing*(arm.y-.33*arm.x);
    } else if(joint==2 || joint==3){
        float h=flex[joint-2];
        float belly=smoothstep(5.,16.,p.z)*(1.-smoothstep(17.,29.,p.z));
        p.y+=belly*h*(.8*smoothstep(-1.,4.,p.y)+.22);
        p.x*=1.+.037*belly*h;
    } else if(joint==6 || joint==7) {
        float h=flex[joint-4];
        float thigh=smoothstep(14.,25.,p.z)*(1.-smoothstep(24.,41.,p.z));
        p.y-=h*thigh*.43;
        p.x*=1.+.024*thigh*h;
    }
    return p;
}

void main() {
    int a=int(binding.x), b=int(binding.y);
    float t=binding.z;
    vec3 A=(bone[a]*vec4(deform(p1,a),1.)).xyz;
    vec3 B=(bone[b]*vec4(deform(p2,b),1.)).xyz;
    vec3 na=normalize(mat3(bone[a])*n1), nb=normalize(mat3(bone[b])*n2);
    vec3 world=mix(A,B,t);
    vec3 N=normalize(mix(na,nb,t));
    // Preserve volume on the outer edge of the joint during flexion.
    float fold=4.*t*(1.-t);
    if(a==0 && (b==2 || b==3)){
        vec3 bind=mat3(bone[0])*normalize(vec3(.41*binding.w,-.02,-.91));
        vec3 swing=normalize(bone[b][2].xyz);
        vec3 axis=cross(bind,swing);
        float angle=acos(clamp(dot(bind,swing),-1.,1.));
        vec3 ra=A-(bone[0]*vec4(binding.w*18.6,0.,147.2,1.)).xyz;
        vec3 rb=B-bone[b][3].xyz;
        float k=.5*tan(.25*angle)/max(.46,length(axis));
        vec3 arcOffset=k*fold*axis;
        float underarm=smoothstep(3.,14.,p2.z);
        world+=cross(arcOffset,ra-rb)*mix(.53,.19,underarm);
        N=normalize(mix(na,nb,t)+.8*cross(arcOffset,na-nb));
    } else {
        world+=N*fold*(1.-dot(na,nb))*(a==0?.62:.87);
    }
    gl_Position=camera*vec4(world,1.);
    n=orient*N;
    base=vec3(.872,.916,.935);
    shine=.09;
    kind=16;
    region=target;
    vec4 groups[6]=vec4[6](weight0,weight1,weight2,weight3,weight4,weight5);
    activity=groups[target/4][target%4];
    local=mix(p1,p2,t);
}