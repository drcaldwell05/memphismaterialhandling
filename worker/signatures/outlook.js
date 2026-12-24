// Same renderer for the private test feed and the offline Outlook harness.
// Employee identity comes from the selected record, never from a typed address.
// A prepared version is not a queue item or permission to update a mailbox.
function outlookPayload(snapshot, expectedId, kind) {
  const p = snapshot?.profile;
  if (!expectedId || typeof expectedId !== 'string' || snapshot?.id !== expectedId ||
      !Number.isSafeInteger(snapshot.version) || snapshot.version < 1 ||
      typeof snapshot.preparedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.preparedAt)) ||
      !['new', 'reply', 'replyAll', 'forward'].includes(kind) || !p ||
      !['name','title','company','email','direct','office','web'].every(k =>
        typeof p[k] === 'string' && (p[k].trim() || k === 'office') && !/[<>\r\n]/.test(p[k])) ||
      !['river','classic','letter'].includes(p.design) || !['full','short'].includes(p.reply)) {
    throw new Error('Invalid signature preview');
  }
  const url = new URL(p.web);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^[^@\s]+@[^@\s]+$/.test(p.email)) throw new Error('Invalid contact details');
  const short = kind !== 'new' && p.reply === 'short';
  return signature(p, p.design, short);
}
