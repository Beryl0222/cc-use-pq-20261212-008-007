# 离线观星教学记录

核对虚构观测站、教室和教师的独立教学材料。所有记录只作离线演示，工具没有设备连接。

```sh
npm ci
npm test
npm run acceptance
node dist/src/main.js --help
```

每个来源是一个由 log 包住的 UTF-8 文件。记录可以跨越任意读取边界。解析支持课程时段、天气窗口、独立观测、教师授权和审核、座位预订。坏片段留下真实字节范围，其余可解析记录按来源和业务身份归档。完整审核依次核对观测是否匹配课程及天气、审查所需证据和实际报名。

到达检查时点后，完整课程可以生成回执和按字节额度交付的学习材料，双方都可以依据真实原件复核。回执包含位置，另有仅含必要材料的教学转交包。

## 相邻课程共享候补办理

`waitlist`（别名 `sharing`）命令把两节时间相邻的课程作为一个办理组，依据全部消息而不是单堂课的预约给出结果：

```sh
node dist/src/main.js waitlist CHUNK AT GROUP STATION=FILE...
# GROUP 可以是 sharing 记录 id、all，或 SESSION-A:SESSION-B[:QUOTA[:DEADLINE]]
node dist/src/main.js waitlist 17 200 share-dawn-dusk schedule=schedule.log bookings=bookings.log
```

日志在原有六类记录之外支持三类业务事件（标签名兼容 `confirm`、`revoke/cancel/withdrawal`、`pool/share` 等别名）：

- `<confirmation id class session learner at/>`：学员在截止时间（`sharing@deadline`，缺省为该课 `starts`，边界为半开）之前对某一课的确认；
- `<revocation id at [learner] [target] [class] [session] [reason]/>`：资格撤销，按学员或具体预约生效，晚于检查时点的撤销不生效；
- `<sharing id first second quota [deadline]/>`：两节相邻课程共享的候补名额总数。

办理结果分三桶：`accepted`（`grant=direct` 为课程自有席位，`grant=shared` 为共享候补池按 `(created,id)` 全局 FIFO 晋升）、`waiting`（带 `queuePosition`）、`failed`（带稳定 `code` 与原因，如 `qualification-revoked`、`confirmed-elsewhere`、`duplicate-learner`）。报告同时返回：

- `totals.available` / `totals.availableSeats`：各课与合计可用席位；
- `totals.waitlistTotal`：仍在候补的申请总数；
- `decisions[].basis` 与 `basis`：每条席位依据的原始 `origin/ordinal/from/to/canonical`，可按字节原样查回；
- `plans`：每堂课仅用自身预约按旧规则独立成立的计划；
- `receipt.digest`：只含规范业务结论的 sha256 回执，异序、重复投递和任意字节切分下保持一致。

一次办理最多统计 6000 条预约与确认事件，超出即报错；同一规范记录的重复投递在归档阶段合并，重复申请不会占用两个席位。库入口为 `src/lesson/waitlist.ts`（另见 `src/lesson/sharing.ts`、`src/lesson/shared-roster.ts`、`src/waitlist.ts` 与 `roster.sharedSeatAssignments`），场景与规模生成器在 `examples/sharing-fixture.ts`，测试见 `tests/shared-waitlist.test.ts`。
