export function ReleaseNotes(){
 return <div className="space-y-4 text-sm">
  <h3 className="text-lg font-semibold text-[#ffd18d]">1.3 beta 3 · A crew with a goal</h3>
  <p>Open Plans → Colony goal for the route to launch. Check Supply &amp; construction to see what the crew needs. Autopilot can clear a site for a missing bed, collect materials and work toward the reactor. You decide when to launch.</p>
  <p>Check More → Work orders → Team &amp; deliveries for assignments. In Colony AI, a connected leader can set the next work priority even when the crew is busy. Switch models for the next decision without losing the session count.</p>
  <h3 className="text-lg font-semibold text-[#ffd18d]">1.3 beta 2 · A working crew</h3>
  <p>Autopilot can build a sewing table and order useful gear. Open Plans or More → Work orders → Team &amp; deliveries to see assignments, pause automation and check the stockpile. Haulers now bring finished workshop goods to a reachable Stockpile Zone. Without a first zone, the workshop keeps goods locally.</p>
  <h3 className="text-lg font-semibold text-[#ffd18d]">Your colony adviser</h3>
  <p>Open More → Colony AI. Choose Connect API for a personal OpenAI API key. In the personal edition, Sign in with ChatGPT uses a local service. Opening an AI app is a manual exchange only.</p>
  <p>Enable Autopilot and select a leader and crew model. The leader picks a job and the crew can pick the worker. Check the decision in Colony AI. Use Disconnect to stop.</p>
  <h3 className="text-lg font-semibold text-[#ffd18d]">1.2.1 · From field to table</h3>
  <p>Open More → Work orders. Choose Food for 16 recipes, Hunt to mark wild animals, Weapons for the forge, or Armor to fit a mining suit. Check the landing party before boarding the reactor.</p>
  <h3 className="text-lg font-semibold text-[#ffd18d]">1.2 beta · Room to grow</h3>
  {[
    ['A second roof','Autopilot can plan a lit annex with a path after the first dorm. Check Build → Room Prefabs for progress, or place a room yourself.'],
    ['Field planning','Choose a seed under Orders → Grow Zone or change the next planting on an existing field. Food, fiber and medicine compete for space.'],
    ['From cotton to coats','Build → Production has a loom and a sewing table. Order clothing for a resident in More → Work orders.'],
    ['Village industry','Mill grain and bake bread, boil dressings or forge tools. Workers walk to the station. Each batch uses materials when it finishes.'],
    ['Six new studies','Research crops, irrigation, specialist clothing, remedies, grinding and tool steel.'],

  ].map(([title,body])=><section key={title}><h4 className="font-bold text-[#9ddabe]">{title}</h4><p>{body}</p></section>)}
  <h3 className="text-lg font-semibold text-[#ffd18d]">1.1.1 · One beta address</h3>
  <p>The beta opens without a Vercel account. To move a colony from an older address, choose All colonies → Export save there and Import save here.</p>
 </div>
}
