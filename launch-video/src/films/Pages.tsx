import { useCurrentFrame } from "remotion";
import { C, FONT } from "../theme";
import { H, W } from "../kit/Phone";
import { CalendarScreen, DetailsScreen, EventScreen, MenuScreen, ReviewScreen, SentScreen, StatusScreen, TrackScreen } from "../kit/screens";

const full = { typed: 1, live: 0 };
/** The app's pages as still pictures for the wall of the launch film; scripts/pages.sh draws them into public/pages. */
export const PAGES = [
  <MenuScreen scroll={0.35} pick={0} press={0} day={1} />, <EventScreen office={1} breakfast={1} pax={50} box={1} press={0} />, <CalendarScreen pick={1} stars={1} />,
  <StatusScreen reached={4} />, <TrackScreen ride={0.55} drawn={1} />, <ReviewScreen seen={6} glow={1} press={0} />, <SentScreen open={1} tick={0.9} pdf={1} />,
  <MenuScreen scroll={1} pick={1} press={0} />, <DetailsScreen name={full} date={full} time={full} deliver={1} place={full} press={0} />, <EventScreen office={1} breakfast={1} pax={50} box={1} press={0} turn={1} />,
];

export const Pages = () => (
  <div style={{ zoom: 1.5, position: "relative", width: W, height: H, overflow: "hidden", fontFamily: FONT.ui, color: C.cream, backgroundColor: C.ink }}>{PAGES[useCurrentFrame()]}</div>
);
