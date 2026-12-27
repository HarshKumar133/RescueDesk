// One initial export and a second courier layout. Time is injectable for the shift walkthrough.
const header =
  'carrier,awb,event_id,status,occurred_at,attempt_no,reason_code,deadline_at,payment_type,consent,contact_owner,available_actions,zone,billed_inr,staff_seconds,recipient_ref,sender_ref,consent_ref,outreach'
export const clockStart = Date.parse('2026-12-21T14:05:00+05:30')
export function shiftFiles(now = clockStart) {
  const stamp = (minutes) => new Date(now + minutes * 60000).toISOString()
  const row = `Blue,P17,Blue1,ndr,${stamp(-13)},1,unreachable,${stamp(25)},COD,yes,merchant,reattempt,Pune,0,0,House-A,Shop,Permit1,none`
  const alternate =
    'courier,waybill,event_id,shipment_status,scan_time,attempt,ndr_reason,action_by,payment_mode,consent_status,owner,allowed_action,service_zone,cost_inr,staff_seconds,recipient_ref,sender_ref,consent_ref,outreach'
  return [
    header + '\n' + row,
    alternate +
      '\n' +
      row
        .replace('Blue,P17,Blue1', 'Red,P17,Red1')
        .replace('merchant', 'carrier')
        .replace('House-A', 'House-B'),
  ]
}
export const progress = (
  id,
  status,
  offset,
  now = clockStart,
) => `carrier,awb,event_id,status,occurred_at,billed_inr,staff_seconds
Blue,P17,${id},${status},${new Date(now + offset * 60000).toISOString()},0,0`
