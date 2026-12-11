export interface BoardSummary {
  boardId: number
  title: string
  startDate: string
  endDate: string
  role: 'CREATOR' | 'MEMBER'
  memberCount: number
  confirmed: boolean
  updatedAt: string
}
