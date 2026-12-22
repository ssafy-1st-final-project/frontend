// 계정에 저장된 팔레트 번호는 보드와 닉네임이 바뀌어도 유지됩니다.
const COLORS = ['#c22e63', '#6947d9', '#087783', '#9c512e', '#426c40', '#395fa7']

export function profileColor(index) {
  return COLORS[index] ?? '#746b68'
}
