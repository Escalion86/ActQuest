const stripUntitledTaskSpoilerSummary = (value) =>
  String(value || '').replace(
    /<summary\b[^>]*\sdata-aq-spoiler-untitled\s*=\s*(?:"true"|'true'|true)(?=[\s>])[^>]*>[\s\S]*?<\/summary\s*>/gi,
    '',
  )

export default stripUntitledTaskSpoilerSummary
