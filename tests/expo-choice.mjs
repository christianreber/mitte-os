import assert from 'node:assert/strict'

// Both compact filters and labelled fields must remain usable near the viewport edges.
export async function openChoice(page,label) {
  const button=page.getByRole('combobox',{name:label,exact:true})
  await button.click()
  const menu=page.getByRole('listbox',{name:label,exact:true})
  await menu.waitFor()
  assert.ok(await menu.evaluate(list=>{
    const rect=list.getBoundingClientRect()
    return rect.left>=0 && rect.top>=0 && rect.right<=innerWidth && rect.bottom<=innerHeight
  }),label+' menu is within the viewport')
  assert.equal(await menu.getByRole('option',{selected:true}).count(),1)
  return menu
}

export async function choose(page,label,option) {
  const menu=await openChoice(page,label)
  const row=typeof option==='number'
    ? menu.getByRole('option').nth(option)
    : menu.getByRole('option',{name:option,exact:true})
  await row.click()
  await menu.waitFor({state:'hidden'})
}
