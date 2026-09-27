import XLSX from 'xlsx'

const filePath =
  'C:\\Users\\Xolile Nxiweni\\Downloads\\Secutel Data Insight Platform\\SDIP-Server\\data\\uploads\\27e279ee-6668-4d58-9ced-cd64bbd43401-VV_Maintenance_Report_cleaned.xlsx'

const workbook = XLSX.readFile(filePath)
const worksheet = workbook.Sheets['Maintenance']

if (!worksheet) {
  throw new Error('Maintenance sheet not found')
}

const rows = XLSX.utils.sheet_to_json(worksheet, {
  header: 1,
  defval: null,
})

console.log(rows.slice(0, 5))
