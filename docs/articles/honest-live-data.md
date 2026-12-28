# Showing live city data without pretending

*Draft for publication.*

CitySync puts earthquakes, weather, air quality, official alerts, river forecasts and news on one globe. The hard part is not
fetching them. It is being honest when a source is late, vague or silent.

## Every value says how real it is

Each item is marked as live, static, media-reported or estimated. For example, we have no free live source for traffic in
Jaipur, so the app works out an estimate, words it as "about", and never lets it alone raise the area score. Made-up data exists only
in the offline demo, and the screen says so.

## No place, no marker

News articles rarely include coordinates. The easy trick is to put them in the publisher's country, which would put an
American report about a flood in Assam in the United States. We place an article only if its headline names a place we
recognise. Ambiguous names such as Georgia and Punjab are left out. Everything else is dropped.

Official Indian alerts have a similar problem: the exact areas are not public. So an alert is placed at the centre of the
state it names, and expired, cancelled and test alerts are removed.

## A gap stays a gap

Each source runs on its own timer, so one failure cannot stop the others. When a source fails, we keep its last good
answer for a while and mark it as stale. After that we show nothing. A missing value is `null` and never 0, because
"no rain" and "we do not know" are different facts.

A failing source is tried again after 30 seconds, then after twice as long each time, up to an hour or its own refresh
interval. Asking faster would only get us blocked for longer.

## Visitors never wait for a feed

Requests are answered from memory. A background scheduler does the fetching, and the browser gets a short message when
something has changed. This also means that many visitors do not turn into many calls to a free public service.

## What it is not

The area score, the "possible link" cards and their thresholds are our own rules, and nobody has yet compared them with what really
happened. CitySync is not an official warning service. What we need first is in
[the list for a validated version](../stable-release.md).
