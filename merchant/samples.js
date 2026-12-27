// Synthetic data for a browser-specific training desk. No external calls.
export const templates = [
  'carrier,shipment_ref,source_event_id,event_type,occurred_at,attempt_no,reason_code,deadline_at,payment_type,consent,contact_owner,available_actions,zone,billed_inr,staff_seconds,arm,recipient_ref,sender_ref,consent_ref,outreach',
  'courier,waybill,event_id,shipment_status,scan_time,attempt,ndr_reason,action_by,payment_mode,consent_status,owner,allowed_action,service_zone,cost_inr,staff_seconds,arm,recipient_ref,sender_ref,consent_ref,outreach',
]
export function sample(now = Date.now()) {
  const files = templates.map((header) => [header])
  const stamp = (minutes) => new Date(now + minutes * 60000).toISOString()
  const carriers = ['Swift Parcel', 'North Line', 'City Post']
  const zones = ['Mumbai', 'Delhi', 'Bengaluru', 'Pune', 'Chennai', 'Hyderabad']
  for (let i = 0; i < 48; i++) {
    const channel = i % 3
    const carrier = carriers[channel]
    const awb = ['SP', 'NL', 'CP'][channel] + (483216 + i * 237)
    const file = files[i % 2]
    const reason = ['unreachable', 'later delivery', 'address issue', 'cod_not_ready', 'refused']
    const failed = i < 7 || i >= 17 ? reason[i % 2] : reason[2 + (i % 3)]
    const due = [12, 26, 43, 64, 115, 186, 254][i] ?? (i < 10 ? 80 + i * 10 : i < 13 ? -45 : 160)
    const first = -32 - i * 6
    const arm = i >= 23 ? (i % 2 ? 'assisted' : 'control') : ''
    file.push(
      [
        carrier,
        awb,
        awb + '-1',
        'NDR',
        stamp(first),
        1,
        failed,
        i === 16 ? '' : stamp(due),
        'COD',
        i === 14 ? 'withdrawn' : 'yes',
        i === 13 || i === 15 ? 'carrier' : 'merchant',
        'reattempt',
        zones[i % 6],
        0,
        0,
        arm,
        'Unit-' + i,
        'DemoShop',
        'Consent-' + i,
        'none',
      ].join(','),
    )
    if (i >= 17) {
      const add = (n, status, time, cost, seconds) =>
        file.push(
          [
            carrier,
            awb,
            awb + '-' + n,
            status,
            stamp(time),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            cost,
            seconds,
            arm,
            '',
            '',
            '',
            '',
          ].join(','),
        )
      add(2, 'requested', first + 9, 0.6, 20)
      if (i > 18) add(3, 'accepted', first + 18, 0, 0)
      if (i > 20) add(4, 'attempted', first + 30, 1.25, 30)
      if (i >= 23) add(5, i % 4 === 0 || i === 41 ? 'returned' : 'delivered', first + 50, 0, 0)
    }
  }
  return files.map((f) => f.join('\n') + '\n')
}
