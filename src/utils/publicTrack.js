/** خروجی JSON نباید مسیر فایل روی دیسک سرور (audioFilePath) را افشا کند. */
function publicTrack(track) {
  if (!track) return track;
  // eslint-disable-next-line no-unused-vars
  const { audioFilePath, audioMimeType, ...rest } = track;
  return rest;
}

module.exports = publicTrack;
