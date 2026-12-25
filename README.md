# CaratFineLux

Website pages: `index.html`, `jewelry.html`, `about.html` and the diamond portal `diamonds.html`.

## Diamond portal (diamonds.html)

The portal shows the loose diamond stock in two views:

- **Table**: one row per stone, like a spreadsheet. Click a column name to sort. The first columns stay in place while you scroll sideways.
- **Grid**: a photo of each stone with its main details.

Buyers can filter by shape, carat, color, clarity, cut, lab and price, search by stock or certificate number, open a stone for all its details, select several stones and send the list on WhatsApp, or download the list as a CSV file.

### Where the stock list lives

The portal first reads the `diamonds` table in the Supabase project **Gems** (organization CFL, `https://mipngqdpapqbwjrdowpp.supabase.co`). Only when that table is empty or cannot be reached does it read a stock file from the `data` folder.

**Supabase table `diamonds`**

- Columns: `stock_no` (unique), `shape`, `carat`, `color`, `clarity`, `cut`, `polish`, `symmetry`, `fluorescence`, `measurements`, `depth_pct`, `table_pct`, `ratio`, `lab`, `cert_no`, `cert_url`, `rap_price`, `discount_pct`, `price_per_ct`, `total_price`, `image_url`, `video_url`, `type`, `location`, `status`, `comments`.
- `extra` (JSON) holds any other column from a supplier's list, for example `{"Girdle": "Medium"}`. Each key is shown under its own name.
- `is_active`: set it to `false` to hide a stone that is sold or on hold without deleting it.
- Row level security is on. The public (anon) key in `js/diamonds.js` can only read rows where `is_active` is true; it cannot add, change or delete anything. Add or change stock in the Supabase dashboard (Table Editor > diamonds, or Insert > Import data from CSV). Never put the `service_role` or secret key in this repository.
- Photos: the public storage bucket `diamonds`. A plain file name in `image_url` (for example `A1234.jpg`) points to that bucket; a full web link is used as it is.
- Daily backup: the **Stock backup** GitHub Action copies the listed stones into `data/diamonds-backup.csv` every night, and the portal uses that file if Supabase does not answer. The daily read also keeps the free Supabase project from being paused for inactivity. A failed run means Supabase did not answer: open the project in the Supabase dashboard and restore it if it is paused.

**Stock file instead of Supabase**

1. Save the stock list from Excel as `diamonds.xlsx` (or as `diamonds.csv`).
2. On GitHub, open the `data` folder of this repository, choose **Add file > Upload files**, drop the file in and commit.
3. The portal shows the new list within a few minutes. Upload a new file with the same name to update it.

The first sheet with a header row is used, and title rows above the header are skipped. Column names are matched loosely, so the usual stock-list names work, for example:

| Field | Header names that work |
|---|---|
| Stock number | Stock No, Stock ID, Stone ID, Packet No, Lot No, Ref |
| Shape | Shape, Shp (RD, OV, PS, EM, CU, PR, RAD, MQ, HS, AS codes are understood) |
| Carat | Carat, Cts, Weight, Wt, Size |
| Color, Clarity | Color, Col, Clarity, Purity |
| Cut, Polish, Symmetry | Cut, Pol, Sym (EX, VG, G, Excellent, Very Good...) |
| Fluorescence | Fluorescence, Fluor, Flour, FL |
| Lab, Certificate | Lab, Cert, Report No, Cert No, Certificate Link |
| Measurements, Depth, Table, Ratio | Measurements, Depth %, Table %, Ratio |
| Prices | Rap, Disc %, $/Ct, Price/ct, Amount, Total, Price |
| Photo, Video | Image, Photo, Image Link, Video, Video Link, 360 |

Any other column is shown too, under its own name. `data/diamonds-template.csv` has a ready header row.

### Photos

- A photo or video column can hold a web link, or the cell can be a hyperlink (for example the text "Image" linked to the photo). Google Drive and Dropbox share links are turned into direct photo links; the files must be shared with "anyone with the link".
- From a stock file without a photo column, put photos in `images/diamonds/`, named with the stock number, for example `A1234.jpg`.
- A stone without a photo shows a line drawing of its shape.

### Settings

At the top of `js/diamonds.js`: the WhatsApp number, the currency of the price columns (`USD`), and `showPrices` (set it to `false` to hide every price).

### Preview

`diamonds.html?demo=1` shows the layout with the sample stones in `data/sample-diamonds.csv` (marked as samples on the page).
