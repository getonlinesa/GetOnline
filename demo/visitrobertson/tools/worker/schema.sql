-- route: the route slug for route_stop_click (empty for other events).
CREATE TABLE IF NOT EXISTS counts (
  site TEXT NOT NULL, slug TEXT NOT NULL, event TEXT NOT NULL, method TEXT NOT NULL DEFAULT '', route TEXT NOT NULL DEFAULT '', day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site, slug, event, method, route, day)
);
