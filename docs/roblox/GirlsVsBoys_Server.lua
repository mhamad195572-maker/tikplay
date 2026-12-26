-- GutPlay x Roblox: Girls vs Boys (Server Script)
-- ضعه كـ Script داخل ServerScriptService. شغّل Allow HTTP Requests من Game Settings > Security.
-- تعليقات وهدايا TikTok LIVE تصل عبر سيرفر GutPlay (GET /api/rbx/poll) وتحرّك اللعبة.

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")

local CONFIG = {
	BASE_URL = "https://gutplay.com",
	TIKTOK_USER = "your_tiktok_username", -- حسابك بدون @
	ACCESS_KEY = "tpk_PUT_YOUR_KEY_HERE", -- مفتاح الوصول من صفحة حسابك على GutPlay
	GIRL_IMAGE = "", -- مثال: "rbxassetid://1234567890" (صورة البنت بعد رفعها على Roblox)
	BOY_IMAGE = "", -- صورة الشاب
	GIRLS_NAME = "GIRLS",
	BOYS_NAME = "BOYS",
	ROUND_SECONDS = 60,
	GIFT_POWER = 1, -- ضرب ماسات الهدية
	TAP_COOLDOWN = 1.2, -- ثانية بين نقطتين لنفس المشاهد
	POLL_EVERY = 1.5, -- ثانية بين كل سحب للأحداث
	DEMO = false, -- true: أحداث وهمية للتجربة بدون تيك توك
}

local PINK = Color3.fromRGB(255, 79, 160)
local BLUE = Color3.fromRGB(31, 160, 255)
local ARENA_W = 64 -- عرض الساحة بالـ studs (يستخدمه كود الكاميرا أيضاً)

Players.CharacterAutoLoads = false

------------------------------------------------------------------ الساحة
local arena = Instance.new("Folder")
arena.Name = "GutPlayArena"
arena.Parent = workspace

local function part(name, size, pos, color, material, transparency)
	local p = Instance.new("Part")
	p.Name = name
	p.Anchored = true
	p.CanCollide = false
	p.Size = size
	p.Position = pos
	p.Color = color
	p.Material = material or Enum.Material.SmoothPlastic
	p.Transparency = transparency or 0
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = arena
	return p
end

local floorA = part("FloorGirls", Vector3.new(ARENA_W / 2 + 40, 1, 60), Vector3.new(-ARENA_W / 4 - 20, -0.5, 0), PINK, Enum.Material.Neon, 0.25)
local floorB = part("FloorBoys", Vector3.new(ARENA_W / 2 + 40, 1, 60), Vector3.new(ARENA_W / 4 + 20, -0.5, 0), BLUE, Enum.Material.Neon, 0.25)
local wallA = part("WallGirls", Vector3.new(ARENA_W / 2 + 40, 50, 1), Vector3.new(-ARENA_W / 4 - 20, 25, -25), Color3.fromRGB(150, 20, 100), Enum.Material.SmoothPlastic)
local wallB = part("WallBoys", Vector3.new(ARENA_W / 2 + 40, 50, 1), Vector3.new(ARENA_W / 4 + 20, 25, -25), Color3.fromRGB(10, 70, 190), Enum.Material.SmoothPlastic)
local divider = part("Divider", Vector3.new(0.6, 50, 0.6), Vector3.new(0, 25, 0), Color3.new(1, 1, 1), Enum.Material.Neon)
local glow = Instance.new("PointLight")
glow.Brightness = 4
glow.Range = 30
glow.Parent = divider

Lighting.ClockTime = 0
Lighting.Brightness = 1
Lighting.Ambient = Color3.fromRGB(120, 120, 140)
Lighting.OutdoorAmbient = Color3.fromRGB(120, 120, 140)

local sparks = Instance.new("ParticleEmitter")
sparks.Rate = 0
sparks.Lifetime = NumberRange.new(0.5, 1)
sparks.Speed = NumberRange.new(14, 28)
sparks.SpreadAngle = Vector2.new(70, 70)
sparks.Size = NumberSequence.new(0.7, 0)
sparks.LightEmission = 1
sparks.Parent = divider

local function makeFigure(name, image, emoji, side)
	local anchor = part(name, Vector3.new(1, 1, 1), Vector3.new(side * 8, 9, 0), Color3.new(1, 1, 1), Enum.Material.SmoothPlastic, 1)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.new(15, 0, 17, 0)
	gui.AlwaysOnTop = false
	gui.LightInfluence = 0
	gui.Adornee = anchor
	gui.Parent = anchor
	local label
	if image ~= "" then
		label = Instance.new("ImageLabel")
		label.Image = image
		label.BackgroundTransparency = 1
		label.ScaleType = Enum.ScaleType.Fit
	else
		label = Instance.new("TextLabel")
		label.Text = emoji
		label.TextScaled = true
		label.BackgroundTransparency = 1
	end
	label.AnchorPoint = Vector2.new(0.5, 1)
	label.Position = UDim2.new(0.5, 0, 1, 0)
	label.Size = UDim2.new(1, 0, 1, 0)
	label.Parent = gui
	return { anchor = anchor, label = label, hit = 0, surge = 0, side = side }
end

local figs = {
	makeFigure("FigureGirl", CONFIG.GIRL_IMAGE, "👧", -1),
	makeFigure("FigureBoy", CONFIG.BOY_IMAGE, "👦", 1),
}

------------------------------------------------------------------ الحالة
local power = { 0, 0 }
local team = {}
local tally = {}
local members = { {}, {} }
local lastTap = {}
local left = CONFIG.ROUND_SECONDS
local over = false
local overAt = 0
local pos = 0 -- موضع خط الفصل بالـ studs
local target = 0
local huds = {}

local function share()
	local t = power[1] + power[2]
	if t <= 0 then
		return 0.5
	end
	return power[1] / t
end

------------------------------------------------------------------ الواجهة (لكل لاعب)
local function mk(class, props, parent)
	local o = Instance.new(class)
	for k, v in pairs(props) do
		o[k] = v
	end
	o.Parent = parent
	return o
end

local function text(parent, str, size, pos, sz, color, anchor)
	return mk("TextLabel", {
		Text = str, TextScaled = true, Font = Enum.Font.GothamBlack, TextColor3 = color or Color3.new(1, 1, 1),
		BackgroundTransparency = 1, Size = sz, Position = pos, AnchorPoint = anchor or Vector2.new(0, 0),
		TextStrokeTransparency = 0.5, ZIndex = 5,
	}, parent)
end

local function buildHud(player)
	local pg = player:WaitForChild("PlayerGui")
	local gui = mk("ScreenGui", { Name = "GutPlayHud", ResetOnSpawn = false, IgnoreGuiInset = true }, pg)
	local h = { gui = gui }
	local function pill(x, color, nameText)
		local f = mk("Frame", { BackgroundColor3 = color, Size = UDim2.new(0.36, 0, 0.055, 0), Position = UDim2.new(x, 0, 0.14, 0), AnchorPoint = Vector2.new(0.5, 0) }, gui)
		mk("UICorner", { CornerRadius = UDim.new(0.3, 0) }, f)
		local n = text(f, nameText, 0, UDim2.new(0.05, 0, 0.1, 0), UDim2.new(0.55, 0, 0.8, 0), nil, nil)
		n.TextXAlignment = Enum.TextXAlignment.Left
		local c = text(f, "0", 0, UDim2.new(0.62, 0, 0.12, 0), UDim2.new(0.33, 0, 0.76, 0), Color3.fromRGB(20, 20, 30), nil)
		c.BackgroundTransparency = 0
		c.BackgroundColor3 = Color3.new(1, 1, 1)
		mk("UICorner", { CornerRadius = UDim.new(0.25, 0) }, c)
		return n, c
	end
	h.nameA, h.countA = pill(0.27, PINK, CONFIG.GIRLS_NAME)
	h.nameB, h.countB = pill(0.73, BLUE, CONFIG.BOYS_NAME)
	h.timer = text(gui, "60", 0, UDim2.new(0.5, 0, 0.135, 0), UDim2.new(0.16, 0, 0.065, 0), Color3.new(1, 1, 1), Vector2.new(0.5, 0))
	h.pctA = text(gui, "50%", 0, UDim2.new(0.05, 0, 0.205, 0), UDim2.new(0.3, 0, 0.06, 0))
	h.pctB = text(gui, "50%", 0, UDim2.new(0.95, 0, 0.205, 0), UDim2.new(0.3, 0, 0.06, 0), nil, Vector2.new(1, 0))
	h.pctA.TextXAlignment = Enum.TextXAlignment.Left
	h.pctB.TextXAlignment = Enum.TextXAlignment.Right
	h.listA = text(gui, "", 0, UDim2.new(0.04, 0, 0.275, 0), UDim2.new(0.38, 0, 0.14, 0))
	h.listB = text(gui, "", 0, UDim2.new(0.96, 0, 0.275, 0), UDim2.new(0.38, 0, 0.14, 0), nil, Vector2.new(1, 0))
	for _, l in ipairs({ h.listA, h.listB }) do
		l.TextScaled = false
		l.TextSize = 22
		l.TextYAlignment = Enum.TextYAlignment.Top
		l.Font = Enum.Font.GothamBold
	end
	h.listA.TextXAlignment = Enum.TextXAlignment.Left
	h.listB.TextXAlignment = Enum.TextXAlignment.Right
	h.hint = text(gui, "Type 1 for " .. CONFIG.GIRLS_NAME .. " or 2 for " .. CONFIG.BOYS_NAME, 0, UDim2.new(0.5, 0, 0.8, 0), UDim2.new(0.8, 0, 0.035, 0), nil, Vector2.new(0.5, 0))
	h.banner = text(gui, "", 0, UDim2.new(0.5, 0, 0.45, 0), UDim2.new(0.8, 0, 0.1, 0), Color3.new(1, 1, 1), Vector2.new(0.5, 0.5))
	h.banner.Visible = false
	return h
end

Players.PlayerAdded:Connect(function(player)
	table.insert(huds, buildHud(player))
end)
for _, pl in ipairs(Players:GetPlayers()) do
	table.insert(huds, buildHud(pl))
end
Players.PlayerRemoving:Connect(function(player)
	for i = #huds, 1, -1 do
		if huds[i].gui == nil or huds[i].gui.Parent == nil then
			table.remove(huds, i)
		end
	end
end)

local function lastNames(list)
	local out = {}
	for i = math.max(1, #list - 5), #list do
		table.insert(out, list[i])
	end
	return table.concat(out, "\n")
end

local function refreshHud()
	local s = share()
	for _, h in ipairs(huds) do
		if h.gui and h.gui.Parent then
			h.countA.Text = tostring(#members[1])
			h.countB.Text = tostring(#members[2])
			h.timer.Text = tostring(math.max(0, math.ceil(left)))
			h.pctA.Text = tostring(math.floor(s * 100 + 0.5)) .. "%"
			h.pctB.Text = tostring(100 - math.floor(s * 100 + 0.5)) .. "%"
			h.listA.Text = lastNames(members[1])
			h.listB.Text = lastNames(members[2])
		end
	end
end

local function banner(str, color)
	for _, h in ipairs(huds) do
		if h.gui and h.gui.Parent then
			h.banner.Text = str
			h.banner.TextColor3 = color or Color3.new(1, 1, 1)
			h.banner.Visible = str ~= ""
		end
	end
end

------------------------------------------------------------------ منطق اللعبة
local function burst(i, n)
	sparks.Color = ColorSequence.new(i == 1 and PINK or BLUE)
	sparks:Emit(n)
	divider.Color = i == 1 and PINK or BLUE
	task.delay(0.15, function()
		divider.Color = Color3.new(1, 1, 1)
	end)
end

local function assign(uid, nick, want)
	local i = team[uid]
	if i == nil or (want ~= nil and want ~= i and power[1] + power[2] == 0) then
		i = want
		if i == nil then
			i = (#members[1] <= #members[2]) and 1 or 2
		end
		team[uid] = i
		table.insert(members[i], nick)
	end
	return i
end

local function add(uid, nick, want, amount, big)
	local i = assign(uid, nick, want)
	power[i] = power[i] + amount
	tally[uid] = tally[uid] or { n = nick, p = 0 }
	tally[uid].p = tally[uid].p + amount
	target = (math.clamp(share(), 0.38, 0.62) - 0.5) * ARENA_W * 2.2
	local f = figs[i]
	if big then
		f.surge = 1
	else
		f.hit = 1
	end
	burst(i, big and 40 or 8)
end

local function wantFromComment(c)
	c = string.lower(c)
	if c == "1" or c == "girls" or c == "girl" or c == "بنات" or c == "بنت" or c == string.lower(CONFIG.GIRLS_NAME) then
		return 1
	elseif c == "2" or c == "boys" or c == "boy" or c == "شباب" or c == "ولد" or c == string.lower(CONFIG.BOYS_NAME) then
		return 2
	end
	return nil
end

local function onEvent(e)
	if over then
		return
	end
	local uid = e.uid ~= "" and e.uid or e.nick
	if uid == "" then
		return
	end
	local nick = e.nick ~= "" and e.nick or uid
	if e.type == "chat" then
		local want = wantFromComment(e.comment or "")
		if want then
			assign(uid, nick, want)
		end
		local now = os.clock()
		if now - (lastTap[uid] or -100) >= CONFIG.TAP_COOLDOWN and team[uid] then
			lastTap[uid] = now
			add(uid, nick, nil, 1, false)
		end
	elseif e.type == "gift" then
		local p = math.max(1, math.floor((e.diamonds or 1) * (e.count or 1) * CONFIG.GIFT_POWER + 0.5))
		add(uid, nick, nil, p, p >= 5)
	end
end

local function resetRound()
	power = { 0, 0 }
	team = {}
	tally = {}
	members = { {}, {} }
	lastTap = {}
	left = CONFIG.ROUND_SECONDS
	over = false
	target = 0
	banner("")
end

local function finishRound()
	over = true
	overAt = os.clock()
	local tie = power[1] == power[2]
	local w = power[1] > power[2] and 1 or 2
	local best, bestP = nil, 0
	for _, t in pairs(tally) do
		if t.p > bestP then
			best, bestP = t.n, t.p
		end
	end
	local msg = tie and "DRAW!" or ((w == 1 and CONFIG.GIRLS_NAME or CONFIG.BOYS_NAME) .. " WIN!")
	if best then
		msg = msg .. "\nMVP: " .. best
	end
	banner(msg, tie and Color3.new(1, 1, 1) or (w == 1 and PINK or BLUE))
end

------------------------------------------------------------------ حلقة الحركة (20 مرة بالثانية)
local acc = 0
RunService.Heartbeat:Connect(function(dt)
	if not over then
		left = left - dt
		if left <= 0 then
			left = 0
			finishRound()
		end
	elseif os.clock() - overAt > 8 then
		resetRound()
	end
	pos = pos + (target - pos) * math.min(1, dt * 4)
	acc = acc + dt
	if acc < 0.05 then
		return
	end
	acc = 0
	local t = os.clock()
	divider.Position = Vector3.new(pos, 25, 0)
	local s = share()
	for i, f in ipairs(figs) do
		local lead = (i == 1) and (s - 0.5) or (0.5 - s)
		local amp = 1 + math.max(0, lead) * 1.4
		f.hit = math.max(0, f.hit - 0.12)
		f.surge = math.max(0, f.surge - 0.04)
		local bob = math.sin(t * 5.5 + i) * 0.4 * amp
		local push = (f.hit * 1.2 + f.surge * 2.8) * -f.side
		f.anchor.Position = Vector3.new(pos + f.side * (8 - bob * 0.5) + push, 9 + math.sin(t * 4.4) * 0.2, 0)
		f.label.Rotation = math.sin(t * 5.5 + i) * 3 * amp * -f.side
		if over then
			local winner = (power[1] > power[2]) and 1 or ((power[2] > power[1]) and 2 or 0)
			local sc = (winner == 0) and 1 or ((winner == i) and 1.15 or 0.88)
			f.label.Size = UDim2.new(sc, 0, sc, 0)
		else
			local sc = 1 + f.surge * 0.12
			f.label.Size = UDim2.new(sc, 0, sc, 0)
		end
	end
	refreshHud()
end)

------------------------------------------------------------------ سحب الأحداث من GutPlay
local since = nil
local started = false
local function poll()
	local url = CONFIG.BASE_URL .. "/api/rbx/poll?user=" .. HttpService:UrlEncode(CONFIG.TIKTOK_USER) .. "&since=" .. tostring(since or 0)
	local ok, res = pcall(function()
		return HttpService:RequestAsync({ Url = url, Method = "GET", Headers = { ["x-access-key"] = CONFIG.ACCESS_KEY } })
	end)
	if not ok or not res.Success then
		warn("[GutPlay] poll failed: " .. tostring(ok and (res.StatusCode .. " " .. res.StatusMessage) or res))
		return
	end
	local okj, data = pcall(function()
		return HttpService:JSONDecode(res.Body)
	end)
	if not okj or type(data) ~= "table" then
		return
	end
	if not started then
		started = true -- أول سحب: نتجاهل القديم ونبدأ من الآن
		since = data.last or 0
		return
	end
	for _, e in ipairs(data.events or {}) do
		onEvent(e)
	end
	since = data.last or since
end

if CONFIG.DEMO then
	task.spawn(function()
		local names = { "Maya", "Omar", "Lina", "Yazan", "Sara", "Khaled", "Nour", "Rami" }
		while true do
			task.wait(0.6)
			local n = names[math.random(#names)]
			if math.random() < 0.2 then
				onEvent({ type = "gift", uid = n, nick = n, diamonds = math.random(1, 30), count = 1 })
			else
				onEvent({ type = "chat", uid = n, nick = n, comment = tostring(math.random(1, 2)) })
			end
		end
	end)
else
	task.spawn(function()
		while true do
			poll()
			task.wait(CONFIG.POLL_EVERY)
		end
	end)
end

refreshHud()
