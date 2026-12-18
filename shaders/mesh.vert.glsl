attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
attribute float aGlow;
uniform mat4 uMVP;
uniform mat4 uView;
varying vec3 vColor;
varying vec3 vNormal;
varying float vGlow;
varying float vDepth;

void main() {
  vec4 mv = uView * vec4(aPos, 1.0);
  vDepth = -mv.z;
  vColor = aColor;
  vNormal = aNormal;
  vGlow = aGlow;
  gl_Position = uMVP * vec4(aPos, 1.0);
}
