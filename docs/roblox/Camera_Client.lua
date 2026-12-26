-- GutPlay x Roblox: كاميرا ثابتة للبث (LocalScript)
-- ضعه كـ LocalScript داخل StarterPlayer > StarterPlayerScripts.
local cam = workspace.CurrentCamera
local ARENA_W = 64
local HEIGHT = 12

local function setCam()
	cam.CameraType = Enum.CameraType.Scriptable
	cam.FieldOfView = 55
	local vp = cam.ViewportSize
	local aspect = vp.X / math.max(1, vp.Y)
	local dist = (ARENA_W / 2 + 6) / (math.tan(math.rad(cam.FieldOfView / 2)) * aspect)
	dist = math.max(dist, 40)
	cam.CFrame = CFrame.lookAt(Vector3.new(0, HEIGHT + 4, dist), Vector3.new(0, HEIGHT, 0))
end

setCam()
cam:GetPropertyChangedSignal("ViewportSize"):Connect(setCam)
