# Global Alcohol Consumption Dashboard

Enterprise-style BI dashboard for global per-capita alcohol consumption (1990–2020). Pure HTML, CSS, and JavaScript — no build step required.

## Live demo

After enabling [GitHub Pages](https://docs.github.com/en/pages) on the `main` branch (root), open:

`https://<your-username>.github.io/<repo-name>/`

The site loads from `index.html` and redirects to the dashboard.

## Run locally

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080/dashboard.html](http://localhost:8080/dashboard.html)

## Features

- Interactive world map with country detail panel
- KPI cards, regional charts, and country comparisons
- 10-year period filters (1990–2000, 2000–2010, 2010–2020, full 1990–2020)
- Global 10-year consumption forecast
- Export to HTML, JSON, and PNG (developer tools panel)
- Dark / light theme

## Data

WHO Global Health Observatory — per-capita alcohol consumption (litres of pure alcohol), 1990–2020.

## Structure

```
index.html          → entry redirect
dashboard.html      → main dashboard
assets/             → CSS, JS
data/consumption.json
countries.geojson
```
