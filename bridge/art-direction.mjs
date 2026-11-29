const treatments={
  'place-card':{focus:'An actual place',arrangement:'Use the place photo as the leading content of the same story as its name, location and opening hours. Align the name and facts to one edge below the image. Give the primary route one easy-to-find action.',avoid:'A decorative hero separated from its only record, nested bordered cards or two labels repeating the place name.'},
  'media-card':{focus:'The work and its creator',arrangement:'Give the actual cover a stable portrait edge; group title, creator and collection action in that order. Keep the same title and cover when a saved item appears in another route.',avoid:'A second cover around authored artwork, a row of decorative pills or an empty shelf represented by fabricated media.'},
  'event-card':{focus:'When and how to attend',arrangement:'Anchor the date in a narrow leading column. Put event title, time and availability together. Place booking next to the matching event.',avoid:'Giving every field its own box or repeating a date already clearly shown.'},
  'metric-card':{focus:'A decision informed by a value',arrangement:'Lead with the primary number and unit. Compare related measures along the same baseline. Use bars/trends only when real data supplies bounds or a series.',avoid:'Unlabelled trends, fictitious percentage changes or empty dashboard panels.'},
  'task-row':{focus:'The next actionable task',arrangement:'Make the task title the strong line, then owner or due date if supplied. Align status and the completion control consistently across compact rows.',avoid:'Large repeated tiles for a checklist or multiple controls for the same change.'},
  'message-row':{focus:'The conversation',arrangement:'Align sender, relevant preview or message and time to a stable reading axis. Keep composer or reply action reachable without covering content.',avoid:'Decorative avatars on every line or compressing the actual message into a badge.'},
  'form-section':{focus:'A successful input',arrangement:'Use persistent labels directly above related fields. Keep validation adjacent to the field, keep entered values and finish with one primary action.',avoid:'Placeholder-only labels or a separate panel around each input.'},
  'detail-card':{focus:'One selected record',arrangement:'Lead with its real name. Present related attributes as aligned pairs or grouped prose; keep secondary actions quieter than the primary task.',avoid:'Duplicated headings on inner cards or adding a graphic that pushes the essential details away.'},
  'record-row':{focus:'Find and compare records',arrangement:'Use a shared leading edge for titles and a single trailing alignment for the relevant state or action. Keep empty, populated and filtered results distinguishable.',avoid:'A repeated outer card for every line of metadata.'}
};
const layouts={
  focus:'Keep the approved centered lead and narrow reading measure. Use most of the mobile content width for the focal asset, with one consistent inset for text.',
  editorial:'In the approved wide lead column, establish one focal subject. Use the narrower column for the next useful item or action.',
  sidebar:'Keep the approved navigation/context column narrower than the work area; make the selected record identifiable on mobile when the columns stack.',
  grid:'Keep the approved comparison grid and repeat the same hierarchy across cells. Use a single stack at small widths.',
  index:'Keep the approved ordered rows, align names and metadata and make the primary scanning key visually stronger than the supporting fields.'
};
export function artDirection(input){
  const selection=Array.isArray(input.screenComponents)?input.screenComponents:[];
  const layout=input.design?.layout;
  return {version:1,layout:layouts[layout]||'Retain the approved layout and its mobile reading order.',
    hierarchy:'Use the selected palette, type, candidate and grid. Establish one focal element per route. Keep the overall look light: a very pale page, white cards with generous radius and a soft wide shadow. Open the first route with one lead card that shows what the service is at a glance: a soft gradient of the accent, the primary number or title large on it, and one line of context. Use saturated colour on that card and the primary action only; never cover most of a screen with a dark field. Separate sections by spacing and surfaces, not by rules and outlined boxes. Avoid monospace type, uppercase tags and numbered technical labels. Keep labels legible against their actual surface. Use one inset per surface.',
    emptyStates:'Leave empty collections on the page surface. Set the illustration and a short invitation to the next action directly on that surface, with open space around both. Avoid enclosing an empty-state message or icon in a tinted outline, tile, shadow or bordered card.',
    controls:'For navigation containing an icon, size the visible glyph itself at 20–24 CSS px inside the platform touch target. Give it a text label or an accessible name; mark selection by more than a color change.',
    routes:selection.map(({index,screen,kind})=>({index,screen,kind,...(treatments[kind]||treatments['record-row'])}))};
}
