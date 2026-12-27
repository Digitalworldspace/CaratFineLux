# CaratFineLux

Website pages: the home page `index.html`, the diamond portal `diamonds.html` and the stock admin `admin.html`. `jewelry.html` and `about.html` only send old links on to `diamonds.html` and the home page.

## Diamond portal (diamonds.html)

The portal shows the diamond stock, certified and non-certified, in two views:

- **Table**: one row per stone, like a spreadsheet. Click a column name to sort. The first columns stay in place while you scroll sideways.
- **Grid**: a photo of each stone with its main details.

Buyers can filter by shape, carat, color, clarity, cut, lab and price, search by stock or certificate number, open a stone for all its details, select several stones and send the list on WhatsApp, or download the list as a CSV file.

### Where the stock list lives

The portal first reads the `diamonds` table in the Supabase project **Gems** (organization CFL, `https://mipngqdpapqbwjrdowpp.supabase.co`). Only when that table is empty or cannot be reached does it read a stock file from the `data` folder.

**Supabase table `diamonds`**

- Columns: `stock_no` (unique), `shape`, `carat`, `color`, `clarity`, `cut`, `polish`, `symmetry`, `fluorescence`, `measurements`, `depth_pct`, `table_pct`, `ratio`, `lab`, `cert_no`, `cert_url`, `rap_price`, `discount_pct`, `price_per_ct`, `total_price`, `image_url`, `video_url`, `type`, `location`, `status`, `comments`.
- `extra` (JSON) holds any other column from a supplier's list, for example `{"Girdle": "Medium"}`. Each key is shown under its own name.
- `is_active`: set it to `false` to hide a stone that is sold or on hold without deleting it.
- Row level security is on. The public (anon) key in `js/diamonds.js` can only read rows where `is_active` is true; it cannot add, change or delete anything. Add or change stock on the admin page (below), or in the Supabase dashboard (Table Editor > diamonds). Never put the `service_role` or secret key in this repository.
- Photos: the public storage bucket `diamonds`. A plain file name in `image_url` (for example `A1234.jpg`) points to that bucket; a full web link is used as it is.

### Stock admin (admin.html)

`https://digitalworldspace.github.io/CaratFineLux/admin.html` is where the stock is managed. It is not linked from the site, and search engines are asked not to list it. Every change is saved straight to the Supabase table, so the portal shows it the next time it loads.

- **Sign in** with a login id and password from the table `admin_logins` (Supabase > Table Editor). Supabase Authentication is not used.
  - Add a login: insert a row with a `login_id` and a `password` of 8 characters or more.
  - Change a password: type the new one over the old one and save. Passwords are stored scrambled (bcrypt) as soon as they are saved, so they can be changed there but not read back. A changed password signs that login out everywhere.
  - Remove a login: delete its row.
- **Add stone** or open a stone to change it. A stone needs its own stock number.
- **Portal switch** on each row shows or hides that stone on the portal. A hidden stone stays in the list.
- **Select** several stones to show, hide or delete them together.
- **Delete** removes the stone from Supabase and from the portal, with the photo and video uploaded for it. It cannot be undone.
- **Photos and videos**: upload a JPG, PNG or WebP photo (made smaller to 1800 px before upload) or an MP4 video of up to 50 MB, or paste a link instead. Uploads go to the `diamonds` bucket.
- **Import Excel** reads an .xlsx or .csv stock list the same way the portal does. A stone whose stock number is already in the list is updated, the others are added, and rows without a stock number are left out. You can choose to hide the stones that are not in the file.
- **Download CSV** saves the whole stock, hidden stones too.

Who may change what is set in Supabase, not in the page. The page holds only the public anon key, and it changes the stock only through the `admin_*` functions in `supabase/2-admin-setup.sql`, which check the session first. A session lasts 30 days. After 10 wrong passwords for one login id, sign-in for it waits 15 minutes. Uploads go into a folder named by a ticket that is valid for 15 minutes, and a file can be removed from the bucket only after Supabase confirms that no stone uses it. Sessions, sign-in attempts and tickets are kept in the schema `cfl_private`, which the API does not expose. The setup SQL is in `supabase/1-diamonds-table.sql` and `supabase/2-admin-setup.sql`. The admin page uses supabase-js 2.121.0 (MIT licence), kept in `js/vendor/`.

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

### Home page stone

The home page header shows a stone in 3D that turns by itself and follows a finger or the mouse. The buttons under it change the stone (seven shape and colour pairs that are in stock), and a tap on the stone, or the link under the buttons, opens those stones on the stock page. The link says how many are in stock now. See `tools/ring-viewer/hero/README.md`.

### See it in a ring

Every stone has a "See it in a ring" button (in the table: the "In a ring" column). It opens the stone in 3D, set in a ring that the buyer can turn and zoom, with six settings (solitaire, halo, hidden halo, pavé band, three stone, bezel) and four metals.

- The stone is drawn from its own row: the shape, the measurements in mm (for example `8.15*8.18*5.05` or `11.24-11.28*6.42`), depth % and table %. A row without measurements is sized from its carat weight. A fancy colour comes from the Fancy Color, Fancy Color Intensity and Fancy Color Overtone columns, so a Vivid Green looks deeper than a Light Pink.
- The ring is a size 6.5 (US) band, so the stone shows at its true size against it. The page says the view is a guide to the look.
- When the buyer asks on WhatsApp from this view, the message says the setting and metal they picked.
- The 3D code is `js/ring-viewer.js`. Visitors download it only when they open the ring view. It is built from `tools/ring-viewer/src` with [three.js](https://threejs.org): to change it, run `npm install` and then `npm run build` in `tools/ring-viewer`.

### Settings

At the top of `js/diamonds.js`: the WhatsApp number, the currency of the price columns (`USD`), and `showPrices` (set it to `false` to hide every price).

### Preview

`diamonds.html?demo=1` shows the layout with the sample stones in `data/sample-diamonds.csv` (marked as samples on the page).
