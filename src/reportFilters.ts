export interface FilterableReport {
  kind: string
  category: string
  zone: string
  date: string
  title: string
  description: string
}

export interface ReportFilters {
  search?: string
  kind?: string
  category?: string
  zone?: string
  date?: string
}

export const filterReports = <T extends FilterableReport>(reports: T[], filters: ReportFilters): T[] => {
  const search = filters.search?.toLowerCase() || ''
  return reports.filter((report) =>
    (!filters.kind || filters.kind === 'all' || report.kind === filters.kind) &&
    (!filters.category || filters.category === 'All categories' || report.category === filters.category) &&
    (!filters.zone || filters.zone === 'All zones' || report.zone === filters.zone) &&
    (!filters.date || report.date === filters.date) &&
    `${report.title} ${report.description} ${report.zone}`.toLowerCase().includes(search)
  )
}
