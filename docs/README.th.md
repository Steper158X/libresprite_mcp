[English](../README.md) | **ภาษาไทย**

# LibreSprite MCP

เซิร์ฟเวอร์ [MCP](https://modelcontextprotocol.io) ที่ให้ผู้ช่วย AI (Claude Code, Claude Desktop, Cursor หรือ MCP client ตัวอื่น) วาดและทำ animation แบบ pixel art ใน **[LibreSprite](https://libresprite.github.io/)**

## ให้ AI ติดตั้งให้

คัดลอกข้อความนี้ไปวางใน Claude Code, Cursor, Codex หรือ AI ตัวไหนก็ได้ที่รันคำสั่งได้ AI จะทำตาม [AI_INSTALL.md](https://github.com/Steper158X/libresprite_mcp/blob/main/AI_INSTALL.md) คือตรวจ Node.js รัน setup จัดการ client ที่ `setup` ไม่รู้จัก แล้วบอกว่าต้องรีสตาร์ตอะไร

```text
Install LibreSprite MCP for me by following
https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/AI_INSTALL.md
```

อยากรันคำสั่งเอง? ดูหัวข้อ [ติดตั้ง](#ติดตั้ง)

## Agent Skills

| Skill | ใช้เมื่อ |
| --- | --- |
| [LibreSprite Animation](../skills/libresprite-animation/SKILL.md) | วางท่าหลัก กำหนดเวลาเฟรม ทำ GIF แบบวนซ้ำ หรือส่งออก sprite sheet |
| [LibreSprite Pixel Studio](../skills/libresprite-pixel-studio/SKILL.md) | วางแนวภาพ แบ่งเลเยอร์ เลือกสีและแสง แล้ววาดฉาก ตัวละคร หรือ UI ที่แก้ไขต่อได้ |

ติดตั้ง LibreSprite MCP ก่อน จากนั้นส่ง `SKILL.md` ที่เหมาะกับงานให้ AI หรือให้ AI โหลด resource ที่ตรงกันจาก `libresprite://skills/` หาก MCP client รองรับ

| โหมด | ใช้เมื่อ | การทำงาน |
| --- | --- | --- |
| **Live (เรียลไทม์)** | เปิด LibreSprite อยู่ | ทุกเส้นที่ AI วาดจะขึ้นบน canvas ของ LibreSprite ทันที คุณดู ซูม หรือวาดไปพร้อมกันได้ |
| **Offline** | ไม่ได้เปิด LibreSprite | เครื่องมือชุดเดียวกันวาดลงสไปรต์ที่เซิร์ฟเวอร์ถือไว้ และบันทึกเป็นไฟล์ `.ase` ทุกครั้งที่มีการเปลี่ยนแปลง export เป็น PNG, GIF หรือ sprite sheet ได้ หรือเปิดใน LibreSprite ทีหลัง |
| **Auto** (ค่าเริ่มต้น) | ตลอดเวลา | ถ้า LibreSprite เชื่อมต่ออยู่ใช้ live ถ้าไม่ใช้ offline |

ทั้งสองโหมดมี **หน้า preview ในเบราว์เซอร์** ที่ `http://127.0.0.1:7787/` ซึ่งอัปเดตภาพทุกครั้งที่ AI วาด จึงติดตามงานได้แม้ไม่ได้เปิด LibreSprite

ทดสอบแล้วกับ **LibreSprite 1.3 บน Windows** ตัวเซิร์ฟเวอร์รันได้ทุกที่ที่มี Node.js บน macOS และ Linux ต่างกันแค่ตำแหน่งโฟลเดอร์ scripts ของ LibreSprite (ดู [หมายเหตุตามระบบปฏิบัติการ](#หมายเหตุตามระบบปฏิบัติการ))


## ตัวอย่างผลงาน

ภาพเคลื่อนไหวทั้งสองชิ้นวาดด้วยเครื่องมือของเซิร์ฟเวอร์นี้ทั้งหมด: [`scripts/make-demos.ts`](../scripts/make-demos.ts) เรียก MCP tool 198 ครั้ง ซึ่งเป็นคำสั่งเดียวกับที่ AI client เรียก รันเองได้ด้วย `npm run demos` (offline) หรือ `LIBRESPRITE_MODE=live npm run demos` เพื่อดูการวาดสดใน LibreSprite ทั้งสองโหมดได้พิกเซลตรงกันทุกจุด

| กองไฟยามค่ำคืน (64×64, 7 layer, 6 เฟรม) | สไลม์กระโดด (32×32, 3 layer, 8 เฟรม) |
| :---: | :---: |
| ![กองไฟใต้ท้องฟ้าเต็มไปด้วยดาว วาดด้วย LibreSprite MCP](demo-campfire.gif) | ![สไลม์สีเขียวกระโดดแบบ squash and stretch วาดด้วย LibreSprite MCP](demo-slime.gif) |
| ไฟลุกไหว ประกายไฟลอยขึ้น ดาวกระพริบ แสงเรืองเต้น | ยืดหดตัว (squash and stretch) เงาเล็กลงตอนลอย หลับตาตอนลงพื้น |

ขั้นตอนการวาดกองไฟทีละ layer:

| 1. ท้องฟ้า ดวงจันทร์ ดาว | 2. เนินเขาและต้นสน | 3. พื้น ฟืน ถ่านไฟ | 4. แสงเรืองและเปลวไฟ |
| :---: | :---: | :---: | :---: |
| ![ขั้นที่ 1](steps/campfire-1-sky.png) | ![ขั้นที่ 2](steps/campfire-2-hills.png) | ![ขั้นที่ 3](steps/campfire-3-ground.png) | ![ขั้นที่ 4](steps/campfire-4-fire.png) |

เฟรมของสไลม์ในรูป sprite sheet (`export_spritesheet`):

![Sprite sheet ของสไลม์](demo-slime-sheet.png)

ไฟล์ต้นฉบับอยู่ที่ [`docs/demo-campfire.ase`](demo-campfire.ase) และ [`docs/demo-slime.ase`](demo-slime.ase) เปิดใน LibreSprite เพื่อดูแต่ละ layer ได้

---

## สารบัญ

- [ให้ AI ติดตั้งให้](#ให้-ai-ติดตั้งให้)
- [Agent Skills](#agent-skills)
- [ตัวอย่างผลงาน](#ตัวอย่างผลงาน)
- [สิ่งที่ต้องมี](#สิ่งที่ต้องมี)
- [ติดตั้ง](#ติดตั้ง)
- [เชื่อมกับ MCP client](#เชื่อมกับ-mcp-client)
- [เริ่มวาด](#เริ่มวาด)
- [รายการเครื่องมือ](#รายการเครื่องมือ)
- [หลักการทำงาน](#หลักการทำงาน)
- [ข้อจำกัด](#ข้อจำกัด-libresprite-13)
- [การตั้งค่า](#การตั้งค่า)
- [แก้ปัญหา](#แก้ปัญหา)
- [ถอนการติดตั้ง](#ถอนการติดตั้ง)
- [สำหรับนักพัฒนา](#สำหรับนักพัฒนา)

---

## สิ่งที่ต้องมี

| รายการ | หมายเหตุ |
| --- | --- |
| Node.js **22.18 ขึ้นไป** | ใช้รันเซิร์ฟเวอร์ ตรวจด้วย `node --version` |
| LibreSprite **1.3** | จำเป็นเฉพาะโหมด live bridge ใช้ระบบ JavaScript scripting ของมัน (`storage.fetch`, `setTimeout`) |
| MCP client | Claude Code, Claude Desktop, Cursor ฯลฯ |

## ติดตั้ง

คำสั่งเดียวจบ ต้องมีแค่ Node.js ไม่ต้อง clone หรือ build เอง

```bash
npx -y libresprite-mcp@latest setup
```

ถ้าไม่อยากโหลดจาก npm ก็ติดตั้งตรงจาก GitHub ได้เหมือนกัน: `npx -y github:Steper158X/libresprite_mcp setup`

`setup` ทำสามอย่างและพิมพ์บอกว่าทำอะไรไปบ้าง

1. เขียน **สคริปต์ bridge** ลงโฟลเดอร์ scripts ของ LibreSprite
   (Windows: `%APPDATA%\LibreSprite\scripts\libresprite-mcp-bridge.js`) ในสคริปต์มีพอร์ตของเซิร์ฟเวอร์และ token ส่วนตัว
2. เก็บสำเนาเซิร์ฟเวอร์ไว้ที่ `~/.libresprite-mcp/app/` เพราะ cache ของ npx อาจถูกล้างเมื่อไรก็ได้
3. **ลงทะเบียนเซิร์ฟเวอร์กับ MCP client ทุกตัวที่เจอ** ได้แก่ Claude Code (`claude mcp add --scope user`), Claude Desktop และ Cursor รายการเดิมใน config จะยังอยู่ครบ และมีการสำรองไฟล์เป็น `.bak` ก่อนแก้ครั้งแรก

```text
MCP clients:
  ✔ claude-code     registered: user scope (all projects)
  ✔ claude-desktop  registered: C:\Users\you\AppData\Roaming\Claude\claude_desktop_config.json
  · cursor          not-found: not installed
```

จากนั้น

1. **รีสตาร์ต MCP client** เพื่อให้โหลดเซิร์ฟเวอร์
2. **ปิดแล้วเปิด LibreSprite ใหม่หนึ่งครั้ง** บรรทัดแรกของสคริปต์คือ `/// listen Paint` ซึ่งทำให้ LibreSprite โหลดสคริปต์เองทันทีที่หน้าต่างเริ่มวาดหน้าจอ หลังจากนี้ bridge จะเริ่มทำงานพร้อม LibreSprite ทุกครั้งโดยไม่ต้องกดอะไร หากต้องการเริ่มหรือรีสตาร์ตเอง ใช้เมนู **Scripts → libresprite-mcp-bridge**

อัปเดตเวอร์ชันได้ด้วยการรันคำสั่งเดิมอีกครั้ง ถ้าจะลบทั้งหมด ดู [ถอนการติดตั้ง](#ถอนการติดตั้ง)

### ตัวเลือกของ `setup`

| ตัวเลือก | ผล |
| --- | --- |
| `--client claude-code,cursor` | ลงทะเบียนเฉพาะ client ที่ระบุ (`claude-code`, `claude-desktop`, `cursor`, `all`) ค่าเริ่มต้นคือ `all` |
| `--no-register` | ติดตั้งแค่สคริปต์ bridge แล้วพิมพ์ config ให้นำไปวางเอง |
| `--dir <โฟลเดอร์>` | โฟลเดอร์ผู้ใช้ของ LibreSprite กรณีไม่ได้อยู่ที่ตำแหน่งปกติ |

### ติดตั้งจาก clone (สำหรับพัฒนาต่อ)

```bash
git clone https://github.com/Steper158X/libresprite_mcp.git
cd libresprite_mcp
npm install            # build เซิร์ฟเวอร์เป็น dist/index.js ให้ด้วย
node dist/index.js setup
```

แบบ clone จะลงทะเบียนตำแหน่งเดิม (`node <clone>/dist/index.js`) build ใหม่แล้วรีสตาร์ต client ก็ใช้ได้เลย

## เชื่อมกับ MCP client

`setup` ทำส่วนนี้ให้แล้วสำหรับ Claude Code, Claude Desktop และ Cursor ถ้าใช้ client อื่น ให้รัน `setup --no-register` แล้วนำสิ่งที่พิมพ์ออกมาไปวาง หน้าตาประมาณนี้

**Claude Code**

```bash
claude mcp add --scope user libresprite -- node /path/เต็ม/ไปยัง/dist/index.js
```

**client ที่ตั้งค่าด้วย JSON**

```json
{
  "mcpServers": {
    "libresprite": {
      "command": "node",
      "args": ["/path/เต็ม/ไปยัง/dist/index.js"]
    }
  }
}
```

ตัวแปรแวดล้อมเพิ่มเติม (ดู [การตั้งค่า](#การตั้งค่า)) ใส่ในบล็อก `"env": { ... }` ข้าง `args`

แก้ config แล้วให้รีสตาร์ต client client จะเป็นฝ่ายเปิดเซิร์ฟเวอร์เอง คุณไม่ต้องรันด้วยมือ

## เริ่มวาด

พิมพ์ในแชท เช่น

> สร้าง canvas 32x32 แล้ววาดแมวส้มยิ้ม แยก layer พื้นหลัง ตัว และหน้า

> ทำเป็น animation กระพริบตา 4 เฟรม เฟรมละ 120 ms แล้ว export เป็น `cat.gif` ขยาย 8 เท่า

> เปิด `C:/art/hero.ase` เพิ่มเส้นขอบสีเข้มรอบ layer "Body" แล้วบันทึก

ควรเริ่มด้วย `get_status` ซึ่งบอกโหมดปัจจุบัน สถานะการเชื่อมต่อ LibreSprite สไปรต์ที่เปิดอยู่ และลิงก์ preview

### ข้อตกลง

- **พิกัด** เริ่มที่ 0 นับจากมุมซ้ายบน หน่วยเป็นพิกเซล
- **เฟรม** นับจาก **1**
- **Layer** อ้างด้วย **ชื่อ** และเรียงจากล่างขึ้นบน เครื่องมือวาดส่วนใหญ่รับ `layer` และ `frame` แบบไม่บังคับ ถ้าไม่ใส่จะใช้ layer และเฟรมที่ active อยู่
- **สี** ใช้ `#RRGGBB`, `#RRGGBBAA`, `#RGB` หรือ `"transparent"` (ลบพิกเซล)
- ค่าเริ่มต้นคือ **แทนที่** พิกเซลเดิม ใส่ `blend: true` ถ้าต้องการให้สีโปร่งแสงผสมกับของเดิม

## รายการเครื่องมือ

### สไปรต์และไฟล์

| เครื่องมือ | พารามิเตอร์ | หน้าที่ |
| --- | --- | --- |
| `get_status` | – | โหมดปัจจุบัน (`live`/`offline`), การเชื่อมต่อ LibreSprite, สรุปสไปรต์, ลิงก์ preview |
| `create_canvas` | `width`, `height`, `background?`, `path?` | สร้างสไปรต์ RGB ใหม่ (1–4096 px) live: เปิดเป็น tab ใหม่ offline: เก็บในหน่วยความจำและเขียนลง `path` (ค่าเริ่มต้นคือไฟล์ `.ase` ใน temp) |
| `open_sprite` | `path` | เปิด `.ase`, `.aseprite` หรือ `.png` สไปรต์แบบ indexed จะถูกแปลงเป็น RGB |
| `get_sprite_info` | – | ขนาด ไฟล์ layer (ชื่อ การแสดงผล group) จำนวนเฟรม ระยะเวลาแต่ละเฟรม layer/เฟรมที่ active |
| `save_sprite` | `path?` | `.ase`/`.aseprite` เก็บ layer และเฟรมครบ `.png` บันทึกเฟรมปัจจุบันแบบรวม layer ถ้าไม่ใส่ `path` จะบันทึกทับไฟล์เดิม |
| `open_in_libresprite` | `path?` | ย้ายสไปรต์ offline เข้าไปเปิดใน LibreSprite ที่เพิ่งเชื่อมต่อ |
| `undo` | `redo?` | ย้อน (หรือทำซ้ำ) การเปลี่ยนพิกเซลล่าสุดของเครื่องมือเหล่านี้ ได้ 50 ขั้น |

### การวาด

| เครื่องมือ | พารามิเตอร์ | หน้าที่ |
| --- | --- | --- |
| `draw_pixels` | `pixels[{x,y,color}]`, `blend?` | วาดทีละพิกเซล (สูงสุด 100,000 ต่อครั้ง) |
| `draw_rows` | `x`, `y`, `rows[]`, `legend{ตัวอักษร: สี}`, `skip?` | วาดแบบ ASCII art: ตัวอักษรหนึ่งตัวคือหนึ่งพิกเซล แปลงเป็นสีผ่าน legend `.` และช่องว่างคือไม่แตะพิกเซลนั้น เหมาะกับหน้า มือ และรายละเอียดเล็ก |
| `draw_line` | `x1`, `y1`, `x2`, `y2`, `color`, `size?`, `blend?` | เส้นตรงแบบ pixel-perfect (Bresenham) `size` > 1 ใช้หัวแปรงสี่เหลี่ยม |
| `draw_path` | `points[[x,y]…]`, `color`, `size?`, `blend?` | เส้นต่อกันผ่านจุดที่กำหนด (ไม่ปิดรูป) |
| `draw_rectangle` | `x`, `y`, `width`, `height`, `color`, `filled?`, `blend?` | สี่เหลี่ยมแบบเส้นขอบหรือเติมสี |
| `draw_ellipse` | `x`, `y`, `width`, `height`, `color`, `filled?`, `blend?` | วงรี/วงกลมในกรอบ ขั้นบันไดพิกเซลสมมาตร |
| `draw_polygon` | `points[[x,y]…]`, `color`, `filled?`, `blend?` | รูปหลายเหลี่ยมปิด |
| `fill_area` | `x`, `y`, `color`, `tolerance?`, `contiguous?` | ถังเทสี `contiguous: false` แทนสีนั้นทั้ง layer |
| `erase_region` | `x?`, `y?`, `width?`, `height?` | ลบสี่เหลี่ยมให้โปร่งใส หรือล้างทั้ง layer ถ้าไม่ระบุสี่เหลี่ยม |
| `replace_color` | `from`, `to`, `tolerance?` | เปลี่ยนสีหนึ่งเป็นอีกสีบน layer |
| `outline` | `color`, `diagonal?`, `region?` | เส้นขอบ 1 px รอบทุกอย่างที่วาดบน layer (ด้านนอก) |
| `flip` | `direction` (`horizontal`/`vertical`), `region?` | กลับด้าน layer หรือบางส่วน |
| `move_pixels` | `dx`, `dy`, `region?`, `wrap?` | เลื่อนพิกเซล พื้นที่ที่ว่างจะโปร่งใส หรือวนกลับอีกด้านเมื่อ `wrap` |

เครื่องมือวาดทุกตัวรับ `layer?` และ `frame?` ด้วย

### Layer และเฟรม

| เครื่องมือ | พารามิเตอร์ | หน้าที่ |
| --- | --- | --- |
| `add_layer` | `name`, `above?` | สร้าง layer ว่างไว้บนสุด หรือเหนือ layer ที่ระบุ แล้วตั้งเป็น active |
| `delete_layer` | `layer` | ลบ layer ในทุกเฟรม |
| `set_layer` | `layer`, `name?`, `visible?`, `opacity?` (0–255) | เปลี่ยนชื่อ ซ่อน/แสดง ปรับความทึบ |
| `select` | `layer?`, `frame?` | ตั้ง layer/เฟรมที่ active |
| `add_frame` | `after?`, `copy?` (ค่าเริ่มต้น `true`) | แทรกเฟรม เป็นสำเนาของเฟรมก่อนหน้า หรือเฟรมว่าง |
| `delete_frame` | `frame` | ลบเฟรม |
| `set_frame_duration` | `ms`, `frames?` | ระยะเวลาเฟรมเป็นมิลลิวินาที (ค่าเริ่มต้นคือทุกเฟรม) |
| `copy_frame_pixels` | `from`, `to`, `layer?` | คัดลอกพิกเซลข้ามเฟรม (layer เดียวหรือทุก layer) แทนที่ของเดิม |

### ตรวจผลงาน

| เครื่องมือ | พารามิเตอร์ | หน้าที่ |
| --- | --- | --- |
| `view_sprite` | `frame?`, `layer?`, `region?`, `allFrames?`, `maxSize?` | ส่งภาพ PNG ขยายแล้วให้ AI ดู `allFrames: true` แสดงทุกเฟรมเรียงกัน `region` ซูมดูเฉพาะส่วน |
| `read_rows` | `region?`, `layer?`, `frame?` | อ่านพิกเซลเป็นแถวข้อความพร้อม legend สี (รูปแบบเดียวกับ `draw_rows`) สูงสุด 128×128 |
| `get_color_stats` | `layer?`, `frame?`, `region?` | สีที่ใช้พร้อมจำนวนพิกเซล จำนวนพิกเซลโปร่งใส และกรอบของภาพ |
| `get_palette` / `set_palette` | `colors[]` | อ่านหรือแทนที่ palette ของสไปรต์ (แสดงในแผง palette ของ LibreSprite) |
| `generate_color_ramp` | `base`, `steps?`, `hueShift?` | ไล่เฉดสีแบบ hue shift (โทนมืดเอียงไปทางฟ้า โทนสว่างเอียงไปทางเหลือง) |

### Export

| เครื่องมือ | พารามิเตอร์ | หน้าที่ |
| --- | --- | --- |
| `export_png` | `path`, `frame?`, `scale?`, `background?` | เฟรมเดียว ขยายแบบ nearest neighbour ได้ และวางบนสีพื้นได้ |
| `export_gif` | `path`, `scale?`, `fromFrame?`, `toFrame?`, `background?` | GIF เคลื่อนไหวตามระยะเวลาของแต่ละเฟรม วนไม่สิ้นสุด |
| `export_spritesheet` | `path`, `columns?`, `scale?` | ทุกเฟรมใน PNG เดียว เรียงเป็นแถวหรือเป็นตาราง |

### เครื่องมือเสริม

| เครื่องมือ | เปิดด้วย | หน้าที่ |
| --- | --- | --- |
| `run_script` | `LIBRESPRITE_MCP_ALLOW_SCRIPT=1` | รัน JavaScript ใดก็ได้ใน LibreSprite (เฉพาะ live) ปิดไว้เป็นค่าเริ่มต้นเพราะทำได้ทุกอย่างที่โปรแกรมทำได้ |

## หลักการทำงาน

```
 AI client ──stdio──▶ libresprite-mcp (Node.js)
                        │
                        ├─ live ──HTTP long-poll──▶ สคริปต์ bridge ใน LibreSprite
                        │                           (เขียนลง cel ของสไปรต์ที่เปิดอยู่)
                        ├─ offline ──▶ สไปรต์ในหน่วยความจำ ──▶ ไฟล์ .ase
                        └─ http://127.0.0.1:7787/ ──▶ preview ในเบราว์เซอร์ (server-sent events)
```

**Bridge** สคริปต์ของ LibreSprite 1.3 เปิด socket ไม่ได้ จึงทำ bridge แบบ WebSocket (อย่างใน Aseprite MCP) ไม่ได้ แต่ยิง HTTP ได้ด้วย `storage.fetch` สคริปต์ bridge จึงคอยส่ง `POST /bridge` ไปที่เซิร์ฟเวอร์ตลอด (long-poll) request แต่ละครั้งส่งผลลัพธ์ของคำสั่งที่เพิ่งรันกลับไป และ response ก็คือคำสั่งชุดถัดไป ถ้ายังไม่มีงาน เซิร์ฟเวอร์จะถือ request ไว้ได้นานสุด 1.5 วินาที คำสั่งใหม่จึงถึง LibreSprite ทันที หนึ่งรอบใช้ราว 60 ms คำสั่งวาดทั่วไปใช้ 150–300 ms

**การวาด** การคำนวณรูปทรงทั้งหมด (เส้น วงรี รูปหลายเหลี่ยม เทสี เส้นขอบ กลับด้าน ฯลฯ) ทำใน Node ทุกครั้งที่เรียกเครื่องมือ เซิร์ฟเวอร์อ่าน layer เป้าหมาย แก้บนสำเนา แล้วส่งเฉพาะพิกเซลที่เปลี่ยน (หรือส่งทั้งภาพถ้าเปลี่ยนเกือบทั้งหมด) โหมด live และ offline จึงได้พิกเซลเหมือนกันทุกจุด และย้อนการเปลี่ยนแปลงได้ทุกครั้ง

**สิ่งที่สคริปต์ทำไม่ได้** API สคริปต์ของ LibreSprite 1.3 สร้างสไปรต์ใหม่ ตั้งเวลาเฟรม ตั้ง opacity ของ layer หรือสร้าง cel บน layer ว่างไม่ได้ งานเหล่านี้เซิร์ฟเวอร์จะเขียนไฟล์ `.ase` แล้วเปิดในโปรแกรม (สำหรับ canvas ใหม่) หรือคัดลอกสไปรต์ที่เปิดอยู่ออกมาเป็น `.ase` แก้ไข แล้วเปิดกลับเข้าไป

**รูปแบบไฟล์** ตัวอ่าน/เขียน `.ase`, PNG และตัวเข้ารหัส GIF เขียนขึ้นเองในโปรเจกต์ ไฟล์ `dist/index.js` จึงไม่ต้องติดตั้ง dependency เพิ่มตอนใช้งาน

**ความปลอดภัย** เซิร์ฟเวอร์ฟังเฉพาะ `127.0.0.1` และปฏิเสธ `Host` header อื่น endpoint ของ bridge ต้องใช้ token สุ่มที่เก็บใน `~/.libresprite-mcp/config.json` และถูกเขียนลงสคริปต์ที่ติดตั้ง

## ข้อจำกัด (LibreSprite 1.3)

- **Ctrl+Z ใน LibreSprite ย้อนสิ่งที่ AI วาดไม่ได้** เพราะสคริปต์เขียนลงภาพตรงๆ นอกประวัติ undo ของโปรแกรม ให้ใช้เครื่องมือ `undo` (50 ขั้น ทำซ้ำได้) ซึ่งย้อนเฉพาะพิกเซลที่การเปลี่ยนแปลงนั้นแตะ งานที่คุณวาดเองตรงอื่นจึงไม่หาย
- **บางคำสั่งจะเปิดไฟล์ใหม่** ได้แก่ `set_frame_duration`, `set_layer` ที่ตั้ง `opacity` และ `add_layer` เมื่อไม่มี layer ใดเต็ม canvas ในทุกเฟรม tab จะถูกแทนที่และประวัติ undo ของโปรแกรมสำหรับไฟล์นั้นจะหายไป
- **canvas ในโหมด live ที่ยังไม่บันทึกจะอยู่ในโฟลเดอร์ temp** canvas จาก `create_canvas` ที่ไม่ระบุ `path` (หรือไฟล์ที่ถูกเปิดใหม่) ชี้ไปที่ไฟล์ temp ให้ใช้ `save_sprite` พร้อม path ที่ต้องการ
- **หนึ่งพอร์ตใช้ได้หนึ่งเซิร์ฟเวอร์** ถ้า MCP client สองตัวเปิดเซิร์ฟเวอร์พร้อมกัน ตัวที่สองจะใช้พอร์ต 7787 ไม่ได้และทำงานได้แค่ offline
- **สไปรต์แบบ indexed และ grayscale จะถูกแปลงเป็น RGB** เมื่อเปิดในโหมด live
- **ลำดับ layer** ในโหมด live layer ใหม่จะอยู่เหนือ layer ที่ถูกใช้เป็นต้นแบบ สคริปต์สลับลำดับ layer ไม่ได้
- group layer ในไฟล์ `.ase` จะถูกเก็บไว้ แต่วาดลงไปตรงๆ ไม่ได้

## การตั้งค่า

ใส่ตัวแปรเหล่านี้ในบล็อก `env` ของ MCP client

| ตัวแปร | ค่าเริ่มต้น | ความหมาย |
| --- | --- | --- |
| `LIBRESPRITE_MODE` | `auto` | `auto`, `live` (error ถ้า LibreSprite ไม่ได้เชื่อมต่อ) หรือ `offline` (ไม่ใช้ LibreSprite เลย) |
| `LIBRESPRITE_MCP_PORT` | `7787` | พอร์ตของ bridge และ preview เปลี่ยนค่าเริ่มต้นได้ใน `~/.libresprite-mcp/config.json` ด้วย |
| `LIBRESPRITE_MCP_WORKDIR` | `<temp>/libresprite-mcp` | ไฟล์ชั่วคราวของโหมด live และสไปรต์ offline ที่ยังไม่ได้ตั้งชื่อ |
| `LIBRESPRITE_MCP_HOME` | `~/.libresprite-mcp` | ที่เก็บ `config.json` (พอร์ตและ token) |
| `LIBRESPRITE_USER_DIR` | อัตโนมัติ | โฟลเดอร์ผู้ใช้ของ LibreSprite ถ้าหาเองไม่เจอ |
| `LIBRESPRITE_MCP_ALLOW_SCRIPT` | ปิด | `1` = เปิดเครื่องมือ `run_script` |
| `LIBRESPRITE_MCP_NO_AUTO_INSTALL` | ปิด | `1` = ไม่ต้องอัปเดตสคริปต์ bridge ตอนเซิร์ฟเวอร์เริ่ม |

ทุกครั้งที่เซิร์ฟเวอร์เริ่มทำงาน จะเขียนสคริปต์ bridge ใหม่ถ้าพอร์ตหรือ token ไม่ตรง (เฉพาะเมื่อโฟลเดอร์ผู้ใช้ของ LibreSprite มีอยู่แล้ว) LibreSprite จะโหลดเวอร์ชันใหม่ในการเปิดครั้งถัดไป

### หมายเหตุตามระบบปฏิบัติการ

| ระบบ | โฟลเดอร์ผู้ใช้ของ LibreSprite (สคริปต์อยู่ใน `scripts/`) |
| --- | --- |
| Windows | `%APPDATA%\LibreSprite` |
| macOS | `~/Library/Application Support/LibreSprite` |
| Linux | `~/.config/libresprite` (ตรวจ `~/.config/LibreSprite` และ `~/.libresprite` ด้วย) |

ทดสอบแล้วเฉพาะ Windows ถ้าโฟลเดอร์ของคุณอยู่ที่อื่น ใช้ `install-script --dir <โฟลเดอร์>` หรือตั้ง `LIBRESPRITE_USER_DIR`

## แก้ปัญหา

| อาการ | วิธีแก้ |
| --- | --- |
| `get_status` บอก `offline` ทั้งที่เปิด LibreSprite อยู่ | LibreSprite ถูกเปิดก่อนติดตั้งสคริปต์ ให้ปิดแล้วเปิดใหม่ หรือรัน **Scripts → libresprite-mcp-bridge** และตรวจว่ามีไฟล์สคริปต์ในโฟลเดอร์ scripts |
| `Port 7787 is already in use` | มี MCP client อีกตัวรันเซิร์ฟเวอร์อยู่ ปิดตัวนั้น หรือให้ตัวหนึ่งใช้ `LIBRESPRITE_MCP_PORT` อื่น (แล้วรัน `install-script` ใหม่โดยตั้งพอร์ตนั้นใน environment) |
| `LibreSprite did not answer … (a dialog may be open)` | มี dialog ค้างใน LibreSprite ซึ่งบล็อกสคริปต์ ปิด dialog แล้วลองใหม่ |
| คอนโซลของ LibreSprite แจ้ง token ไม่ถูกต้อง | config เปลี่ยน ให้รัน `setup` อีกครั้งแล้วเปิด LibreSprite ใหม่ |
| งานที่ AI วาดไม่อยู่ในประวัติ undo ของ LibreSprite | เป็นพฤติกรรมปกติ ใช้เครื่องมือ `undo` |
| หน้า preview ไม่ขึ้นภาพ | preview อัปเดตหลังคำสั่งวาดขณะเปิดหน้าไว้เท่านั้น ลองวาดอะไรสักอย่าง หรือดูลิงก์จาก `get_status` |

## ถอนการติดตั้ง

```bash
npx -y libresprite-mcp@latest uninstall
```

คำสั่งนี้ถอดเซิร์ฟเวอร์ออกจาก Claude Code, Claude Desktop และ Cursor ลบสคริปต์ bridge ออกจากโฟลเดอร์ `scripts` ของ LibreSprite และลบ `~/.libresprite-mcp/app/` แต่จะเก็บ `~/.libresprite-mcp/config.json` (พอร์ตและ token) และ `<temp>/libresprite-mcp/` ไว้ ลบเองได้ถ้าต้องการ

## สำหรับนักพัฒนา

```bash
npm install
npm run typecheck
npm test                       # unit test + end-to-end แบบ offline ผ่าน MCP client จริง
npm run build                  # สร้าง dist/index.js
node src/index.ts              # รันจาก source (Node รัน TypeScript ได้โดยตรง)
node scripts/live-smoke.ts "C:/Program Files/LibreSprite/libresprite.exe"
```

`live-smoke.ts` เปิดเซิร์ฟเวอร์บนพอร์ตแยก เปิด LibreSprite อีกตัวพร้อม bridge เรียกเครื่องมือราว 30 ครั้ง (วาด layer เฟรม ระยะเวลาเฟรม undo บันทึก export) แล้วตรวจผลลัพธ์

### โครงสร้างโปรเจกต์

```
libresprite-script/libresprite-mcp-bridge.js   สคริปต์ที่รันใน LibreSprite
src/index.ts          CLI: serve / setup / uninstall / install-script
src/clients.ts        ลงทะเบียนกับ Claude Code, Claude Desktop, Cursor
src/server.ts         MCP server และคำแนะนำสำหรับ AI
src/bridge.ts         HTTP server: long-poll ของ bridge, หน้า preview, SSE
src/context.ts        การเลือกโหมด, ประวัติ undo, ฟังก์ชันช่วยของเครื่องมือ
src/backend.ts        interface ของ backend + backend แบบ offline
src/live.ts           backend แบบ live (สั่ง LibreSprite ผ่าน bridge)
src/install.ts        config, token, การติดตั้งสคริปต์
src/doc/              โมเดลสไปรต์, codec .ase / PNG / GIF, อัลกอริทึมวาด
src/tools/            MCP tools (sprite, draw, layers, inspect)
tests/                ชุดทดสอบ node:test
docs/                 ภาพตัวอย่าง (สร้างโดย scripts/make-demos.ts)
scripts/              build, live smoke test, สร้างภาพตัวอย่าง
```

## License

MIT
