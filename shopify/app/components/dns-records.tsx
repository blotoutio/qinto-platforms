import type { DnsRecord } from '../services/dashboard.types'

type Props = { records: DnsRecord[] }

export function DnsRecords({ records }: Props) {
  if (records.length === 0) {
    return null
  }

  return (
    <s-table>
      <s-table-header-row>
        <s-table-header listSlot='kicker'>Type</s-table-header>
        <s-table-header listSlot='primary'>Name</s-table-header>
        <s-table-header listSlot='secondary'>Value</s-table-header>
        <s-table-header listSlot='inline'>Status</s-table-header>
      </s-table-header-row>
      <s-table-body>
        {records.map((record) => (
          <s-table-row key={`${record.type}:${record.name}:${record.value}`}>
            <s-table-cell>{record.type}</s-table-cell>
            <s-table-cell>{record.name}</s-table-cell>
            <s-table-cell>{record.value}</s-table-cell>
            <s-table-cell>
              <s-badge tone={record.verified ? 'success' : 'warning'}>{record.verified ? 'Found' : 'Not found yet'}</s-badge>
            </s-table-cell>
          </s-table-row>
        ))}
      </s-table-body>
    </s-table>
  )
}
