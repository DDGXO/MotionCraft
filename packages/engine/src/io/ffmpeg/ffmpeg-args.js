function buildEncodeArguments({
  fps = 30,
  hasAudio = false,
  codec = "h264",
  crf = 26,
  audioBitrate = 128,
  preset = "ultrafast"
} = {}) {
  const isHevc = codec === "h265";
  const args = ["-hide_banner", "-loglevel", "error", "-framerate", String(fps), "-i", "frame%06d.jpg"];
  if (hasAudio) args.push("-i", "audio.wav");
  args.push("-c:v", isHevc ? "libx265" : "libx264");
  args.push("-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p");
  if (isHevc) args.push("-tag:v", "hvc1");
  if (hasAudio) args.push("-c:a", "aac", "-b:a", Math.round(audioBitrate) + "k", "-shortest");
  args.push("-movflags", "+faststart", "out.mp4");
  return args;
}

export { buildEncodeArguments };
