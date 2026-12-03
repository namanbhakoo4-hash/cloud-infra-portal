
import { useCallback, useEffect, useRef, useState } from 'react'

import { useNavigate } from 'react-router-dom'

import './UserDashboard.css'

import './ExistingSubnetButtons.css'
import RouteTableBuilder from '../components/RouteTableBuilder'
import BomCsvDownload from '../components/BomCsvDownload'
import AppShell from '../components/AppShell'
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ClockIcon,
  CloudLogoIcon,
  FilePlusIcon,
  GlobeIcon,
  LayersIcon,
  LayoutGridIcon,
  ListIcon,
  NetworkIcon,
  PlusIcon,
  RefreshIcon,
  RouteIcon,
  ServerIcon,
  XIcon
} from '../components/Icons'
import '../components/RouteTableBuilder.css'

const API = ''

const PROVIDERS = {

  aws: 'Amazon Web Services (AWS)',

  azure: 'Microsoft Azure',

  gcp: 'Google Cloud Platform'

}

const CIDR_PREFIXES = Array.from({ length: 21 }, (_, index) => index + 8)

const SUBNET_ADDRESS_OPTIONS = Array.from({ length: 13 }, (_, index) => {
  const prefix = index + 16
  const addresses = 2 ** (32 - prefix)

  return {
    prefix,
    addresses,
    label: new Intl.NumberFormat('en-US').format(addresses)
  }
})

const EBS_TYPES = [

  ['gp3', 'General Purpose SSD (gp3)'],

  ['gp2', 'General Purpose SSD (gp2)'],

  ['standard', 'Magnetic (standard)']

]

const authHeaders = () => ({

  Authorization: `Bearer ${localStorage.getItem('token')}`

})

const awsId = (value, prefix) =>

  new RegExp(`^${prefix}-[a-fA-F0-9]{8}([a-fA-F0-9]{9})?$`).test(

    String(value || '')

  )

const newKey = () =>

  `resource_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`

const newSubnet = (type = 'private', ipv4Cidr = '') => ({

  resourceKey: newKey(),

  name: '',

  availabilityZone: '',

  ipv4Cidr,

  usableIpCount: 0,

  subnetType: type,

  mapPublicIpOnLaunch: false

})

const newVpc = () => ({

  resourceKey: newKey(),

  service: 'VPC',

  region: '',

  resourceName: '',

  vpcConfiguration: {

    mode: '',


    name: '',

    ipv4Cidr: '10.0.0.0/16',

    ipv6Mode: 'none',

    tenancy: 'default',

    enableDnsSupport: true,

    enableDnsHostnames: true,

    subnets: [
      { ...newSubnet('public'), availabilityZone: 'ap-south-1a' },
      { ...newSubnet('private'), availabilityZone: 'ap-south-1b' }
    ],

    subnetCount: '',

    subnetConfiguration: '',

    createInternetGateway: false,

    natGatewayMode: 'none',

    existingVpcId: '',

    existingVpcCidr: '',

    existingSubnets: [],

    createdSubnets: [],

    existingRouteTableId: '',
    routeTables: []

  }

})

const newEc2 = () => ({

  resourceKey: newKey(),

  service: 'EC2',

  region: '',

  resourceName: '',

  cpu: '',

  ram: '',

  instanceType: '',

  operatingSystem: '',

  operatingSystemType: '',

  storage: 20,

  storageType: '',

  quantity: '',

  ec2Configuration: {

    instanceName: '',

    instanceType: '',

    keyPairName: '',

    operatingSystem: '',

    operatingSystemType: '',

    quantity: '',

    network: {

      vpcSource: '',

      vpcResourceKey: '',

      vpcId: '',

      subnetResourceKey: '',

      subnetId: '',

      associatePublicIpAddress: false,

      securityGroupMode: '',

      securityGroupIds: [],

      securityGroup: {

        name: '',

        description: '',

        ingressRules: [],

        egressRules: []

      }

    },

    instanceProfileMode: 'none',

    instanceProfileName: ''

  },

  ebsVolumes: []

})

const newBlankResource = () => ({

  resourceKey: newKey(),

  service: '',

  resourceName: ''

})

function parseCidr(value) {

  const match = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(

    String(value || '')

  )

  if (!match) return null

  const octets = match[1].split('.').map(Number)

  const prefix = Number(match[2])

  if (

    octets.some((number) => number < 0 || number > 255) ||

    prefix < 0 ||

    prefix > 32

  ) {

    return null

  }

  const address = octets.reduce(

    (value, octet) => ((value << 8) | octet) >>> 0,

    0

  )

  const mask = prefix === 0

    ? 0

    : (0xffffffff << (32 - prefix)) >>> 0

  const start = (address & mask) >>> 0

  if (start !== address) return null

  return {

    start,

    end: (start | (~mask >>> 0)) >>> 0,

    prefix

  }

}

function intToIp(number) {
  return [24, 16, 8, 0]
    .map((shift) => (number >>> shift) & 255)
    .join('.')
}

function ipv4AddressesForCidr(cidrValue) {
  const cidr = parseCidr(cidrValue)
  if (!cidr) return 0
  return 2 ** (32 - cidr.prefix)
}

function prefixForAddressCapacity(requiredAddresses, vpcPrefix) {
  const requested = Number(requiredAddresses)
  const minimumPrefix = Math.max(16, Number(vpcPrefix) || 16)

  if (
    !Number.isInteger(requested) ||
    requested < 16 ||
    requested > 65536 ||
    minimumPrefix > 28
  ) {
    return null
  }

  for (let prefix = 28; prefix >= minimumPrefix; prefix -= 1) {
    if (2 ** (32 - prefix) >= requested) return prefix
  }

  return null
}

function allocateSubnetCidr(vpcCidrValue, subnetList, prefix, excludeIndex = -1) {
  const vpc = parseCidr(vpcCidrValue)
  if (!vpc || !Number.isInteger(Number(prefix)) || Number(prefix) < vpc.prefix || Number(prefix) > 28) {
    return ''
  }

  const blockSize = 2 ** (32 - Number(prefix))
  const occupied = (subnetList || [])
    .filter((_, index) => index !== excludeIndex)
    .map((subnet) => parseCidr(subnet.ipv4Cidr))
    .filter(Boolean)
    .sort((a, b) => a.start - b.start)

  let candidate = Math.ceil(vpc.start / blockSize) * blockSize

  while (candidate + blockSize - 1 <= vpc.end) {
    const conflict = occupied.find((item) =>
      candidate <= item.end && item.start <= candidate + blockSize - 1
    )

    if (!conflict) {
      return `${intToIp(candidate >>> 0)}/${prefix}`
    }

    candidate = Math.ceil((conflict.end + 1) / blockSize) * blockSize
  }

  return ''
}

function validateResources(resources, instanceTypes) {

  const keys = new Set()

  const vpcs = new Map()

  const subnets = new Map()

  for (const [index, resource] of resources.entries()) {

    const label = `Resource ${index + 1}`

    if (!['VPC', 'EC2'].includes(resource.service)) {

      return `${label}: select Amazon VPC or Amazon EC2.`

    }

    if (keys.has(resource.resourceKey)) {

      return `${label}: duplicate resource key.`

    }

    keys.add(resource.resourceKey)

    const resourceRegion = String(resource.region || '').trim()
    if (!/^[a-z]{2}(?:-gov)?-[a-z]+-\d+$/.test(resourceRegion)) {
      return `${label}: select a valid AWS Region.`
    }

    if (resource.service === 'EC2') {
      if (!String(resource.resourceName || '').trim()) {
        return `${label}: enter an EC2 Resource Name.`
      }
      continue
    }

    const config = resource.vpcConfiguration

    if (!['new', 'existing'].includes(config.mode)) {
      return `${label}: select a VPC Option.`
    }

    if (config.mode === 'new' && !String(config.name || '').trim()) {
      return `${label}: enter a VPC Name.`
    }

    if (config.mode === 'existing') {

      if (!awsId(config.existingVpcId, 'vpc')) {
        return `${label}: enter a valid existing VPC ID.`
      }

      const createdSubnetList = Array.isArray(config.createdSubnets)
        ? config.createdSubnets
        : []
      const needsCidrValidation = createdSubnetList.length > 0
      const existingVpcCidr = needsCidrValidation
        ? parseCidr(config.existingVpcCidr)
        : null

      if (needsCidrValidation && (
        !existingVpcCidr ||
        existingVpcCidr.prefix < 16 ||
        existingVpcCidr.prefix > 28
      )) {
        return `${label}: enter a valid existing VPC CIDR (/16 to /28) before creating new subnets.`
      }

      const occupiedCidrs = []

      for (const [subnetIndex, subnet] of config.existingSubnets.entries()) {
        if (!awsId(subnet.subnetId, 'subnet')) {
          return `${label}: enter a valid subnet ID for existing subnet ${subnetIndex + 1}.`
        }
        if (!subnet.resourceKey) {
          return `${label}: an existing subnet is missing its resource key.`
        }
        if (subnets.has(subnet.resourceKey)) {
          return `${label}: duplicate existing subnet entry.`
        }

        if (needsCidrValidation) {
          const existingCidr = parseCidr(subnet.ipv4Cidr)
          if (
            !existingCidr ||
            existingCidr.prefix < existingVpcCidr.prefix ||
            existingCidr.prefix > 28
          ) {
            return `${label}: enter a valid CIDR (/${existingVpcCidr.prefix} to /28) for existing subnet ${subnetIndex + 1}.`
          }
          if (
            existingCidr.start < existingVpcCidr.start ||
            existingCidr.end > existingVpcCidr.end
          ) {
            return `${label}: existing subnet ${subnetIndex + 1} CIDR must be inside the existing VPC CIDR.`
          }
          if (occupiedCidrs.some((other) =>
            existingCidr.start <= other.end && other.start <= existingCidr.end
          )) {
            return `${label}: existing subnet ${subnetIndex + 1} CIDR overlaps another subnet.`
          }
          occupiedCidrs.push(existingCidr)
        }

        subnets.set(subnet.resourceKey, {
          vpcKey: resource.resourceKey,
          type: subnet.subnetType || 'private'
        })
      }

      for (const [subnetIndex, subnet] of createdSubnetList.entries()) {
        const subnetLabel = `${label}, new subnet ${subnetIndex + 1}`
        const cidr = parseCidr(subnet.ipv4Cidr)

        if (
          !cidr ||
          cidr.prefix < existingVpcCidr.prefix ||
          cidr.prefix > 28
        ) {
          return `${subnetLabel}: enter a valid subnet CIDR within the existing VPC prefix range.`
        }
        if (
          cidr.start < existingVpcCidr.start ||
          cidr.end > existingVpcCidr.end
        ) {
          return `${subnetLabel}: CIDR must be inside the existing VPC.`
        }
        if (occupiedCidrs.some((other) =>
          cidr.start <= other.end && other.start <= cidr.end
        )) {
          return `${subnetLabel}: subnet CIDR overlaps an existing or newly created subnet.`
        }
        occupiedCidrs.push(cidr)

        if (!subnet.resourceKey) {
          return `${subnetLabel}: subnet is missing its resource key.`
        }
        if (!String(subnet.name || '').trim()) {
          return `${subnetLabel}: enter a subnet name.`
        }
        if (subnets.has(subnet.resourceKey)) {
          return `${subnetLabel}: duplicate subnet entry.`
        }
        if (!['public', 'private'].includes(subnet.subnetType)) {
          return `${subnetLabel}: select public or private subnet type.`
        }
        if (!new RegExp(`^${resourceRegion}[a-z]$`).test(subnet.availabilityZone || '')) {
          return `${subnetLabel}: select an availability zone in ${resourceRegion}.`
        }

        subnets.set(subnet.resourceKey, {
          vpcKey: resource.resourceKey,
          type: subnet.subnetType
        })
      }

      if (config.existingRouteTableId && !awsId(config.existingRouteTableId, 'rtb')) {
        return `${label}: enter a valid existing route table ID or leave it blank.`
      }

      const existingRouteTables = Array.isArray(config.routeTables) ? config.routeTables : []
      const routeTableIds = new Set()
      const routeIds = new Set()
      const associatedSubnetKeys = new Set()
      const associatedSubnetIds = new Set(
        config.existingSubnets.map((subnet) => String(subnet.subnetId || '').trim()).filter(Boolean)
      )
      const existingSubnetKeys = new Set([
        ...config.existingSubnets.map((subnet) => subnet.resourceKey),
        ...createdSubnetList.map((subnet) => subnet.resourceKey)
      ])

      for (const [tableIndex, table] of existingRouteTables.entries()) {
        const tableLabel = `${label}, route table ${tableIndex + 1}`
        if (!table.id || routeTableIds.has(table.id)) {
          return `${tableLabel}: missing or duplicate route table identifier.`
        }
        routeTableIds.add(table.id)

        const destinations = new Set()
        for (const [routeIndex, route] of (table.routes || []).entries()) {
          const routeLabel = `${tableLabel}, route ${routeIndex + 1}`
          if (!parseCidr(route.destinationCidr)) {
            return `${routeLabel}: enter a valid destination IPv4 CIDR.`
          }
          if (destinations.has(route.destinationCidr)) {
            return `${routeLabel}: duplicate destination CIDR in this route table.`
          }
          destinations.add(route.destinationCidr)
          if (!route.id || routeIds.has(route.id)) {
            return `${routeLabel}: missing or duplicate route identifier.`
          }
          routeIds.add(route.id)

          const targetPrefixes = {
            virtual_private_gateway: 'vgw',
            vpc_peering: 'pcx',
            transit_gateway: 'tgw',
            network_interface: 'eni'
          }
          const requiredPrefix = targetPrefixes[route.targetType]
          if (!['internet_gateway', 'nat_gateway', ...Object.keys(targetPrefixes)].includes(route.targetType)) {
            return `${routeLabel}: select a supported route target.`
          }
          if (requiredPrefix && !awsId(route.targetId, requiredPrefix)) {
            return `${routeLabel}: enter a valid ${requiredPrefix.toUpperCase()} target ID.`
          }
        }

        for (const subnetKey of table.associatedSubnetKeys || []) {
          if (!existingSubnetKeys.has(subnetKey)) {
            return `${tableLabel}: an associated subnet does not belong to this VPC.`
          }
          if (associatedSubnetKeys.has(subnetKey)) {
            return `${tableLabel}: a subnet cannot be associated with multiple route tables.`
          }
          associatedSubnetKeys.add(subnetKey)
        }

        for (const [subnetIdIndex, subnetIdValue] of (table.associatedSubnetIds || []).entries()) {
          const subnetId = String(subnetIdValue || '').trim()
          if (!awsId(subnetId, 'subnet')) {
            return `${tableLabel}: enter a valid AWS Subnet ID in direct entry ${subnetIdIndex + 1}.`
          }
          if (associatedSubnetIds.has(subnetId)) {
            return `${tableLabel}: this Subnet ID is already configured or associated with another route table.`
          }
          associatedSubnetIds.add(subnetId)
        }
      }

      vpcs.set(resource.resourceKey, resource)

      continue

    }

    if (!['1', '2', '3', '4'].includes(String(config.subnetCount || ''))) {
      return `${label}: select the number of subnets.`
    }

    if (!['public-private', 'public', 'private'].includes(config.subnetConfiguration)) {
      return `${label}: select a subnet configuration.`
    }

    if (!Array.isArray(config.subnets) || config.subnets.length !== Number(config.subnetCount)) {
      return `${label}: configure the selected number of subnets.`
    }

    for (const [subnetIndex, subnet] of config.subnets.entries()) {
      const subnetLabel = `${label}, subnet ${subnetIndex + 1}`
      if (!String(subnet.name || '').trim()) {
        return `${subnetLabel}: enter a subnet name.`
      }
      if (!['public', 'private'].includes(subnet.subnetType)) {
        return `${subnetLabel}: select a subnet type.`
      }
    }

    const vpcCidr = parseCidr(config.ipv4Cidr)

    if (!vpcCidr || vpcCidr.prefix < 16 || vpcCidr.prefix > 28) {

      return `${label}: enter a valid VPC CIDR (/16 to /28).`

    }

    const subnetList = config.subnets || []
const previousCidrs = []

    let hasPublicSubnet = false

    for (const [subnetIndex, subnet] of subnetList.entries()) {

      const subnetLabel = `${label}, subnet ${subnetIndex + 1}`

      const cidr = parseCidr(subnet.ipv4Cidr)

      if (!cidr || cidr.prefix < vpcCidr.prefix || cidr.prefix > 28) {

        return `${subnetLabel}: enter a valid subnet CIDR within the VPC prefix range.`

      }

      const requestedAddresses = Number(
        subnet.usableIpCount || ipv4AddressesForCidr(subnet.ipv4Cidr)
      )

      if (
        !Number.isInteger(requestedAddresses) ||
        requestedAddresses < 16 ||
        requestedAddresses > ipv4AddressesForCidr(subnet.ipv4Cidr)
      ) {

        return `${subnetLabel}: select an IPv4 address requirement between 16 and the capacity of its selected CIDR.`

      }

      if (

        cidr.start < vpcCidr.start ||

        cidr.end > vpcCidr.end

      ) {

        return `${subnetLabel}: CIDR must be inside the VPC.`

      }

      if (previousCidrs.some(

        (other) =>

          cidr.start <= other.end && other.start <= cidr.end

      )) {

        return `${subnetLabel}: subnet CIDRs overlap.`

      }

      previousCidrs.push(cidr)

      if (!new RegExp(`^${resourceRegion}[a-z]$`).test(

        subnet.availabilityZone

      )) {

        return `${subnetLabel}: select an availability zone.`

      }

      if (subnets.has(subnet.resourceKey)) {

        return `${subnetLabel}: duplicate subnet key.`

      }

      if (subnet.subnetType === 'public') {

        hasPublicSubnet = true

      }

      subnets.set(subnet.resourceKey, {

        vpcKey: resource.resourceKey,

        type: subnet.subnetType

      })

    }

    const routeTables = Array.isArray(config.routeTables) ? config.routeTables : []
    let hasInternetGatewayRoute = Boolean(config.createInternetGateway)
    let hasNatGatewayRoute = config.natGatewayMode === 'single'
    const routeTableIds = new Set()
    const routeIds = new Set()
    const associatedSubnetKeys = new Set()
    const subnetByKey = new Map(subnetList.map((subnet) => [subnet.resourceKey, subnet]))

    if (routeTables.length > 0) {
      hasInternetGatewayRoute = false
      hasNatGatewayRoute = false

      for (const [tableIndex, table] of routeTables.entries()) {
        const tableLabel = `${label}, route table ${tableIndex + 1}`
        if (!table.id || routeTableIds.has(table.id)) {
          return `${tableLabel}: missing or duplicate route table identifier.`
        }
        routeTableIds.add(table.id)

        const destinations = new Set()
        const routes = Array.isArray(table.routes) ? table.routes : []
        for (const [routeIndex, route] of routes.entries()) {
          const routeLabel = `${tableLabel}, route ${routeIndex + 1}`
          if (!parseCidr(route.destinationCidr)) {
            return `${routeLabel}: enter a valid destination IPv4 CIDR.`
          }
          if (destinations.has(route.destinationCidr)) {
            return `${routeLabel}: duplicate destination CIDR in this route table.`
          }
          destinations.add(route.destinationCidr)

          if (!route.id || routeIds.has(route.id)) {
            return `${routeLabel}: missing or duplicate route identifier.`
          }
          routeIds.add(route.id)

          const supportedTargets = [
            'internet_gateway',
            'nat_gateway',
            'virtual_private_gateway',
            'vpc_peering',
            'transit_gateway',
            'network_interface'
          ]
          if (!supportedTargets.includes(route.targetType)) {
            return `${routeLabel}: select a supported route target.`
          }

          const externalTargetPrefixes = {
            virtual_private_gateway: 'vgw',
            vpc_peering: 'pcx',
            transit_gateway: 'tgw',
            network_interface: 'eni'
          }
          const requiredPrefix = externalTargetPrefixes[route.targetType]
          if (requiredPrefix && !awsId(route.targetId, requiredPrefix)) {
            return `${routeLabel}: enter a valid ${requiredPrefix.toUpperCase()} target ID.`
          }

          if (route.targetType === 'internet_gateway') hasInternetGatewayRoute = true
          if (route.targetType === 'nat_gateway') hasNatGatewayRoute = true
        }

        for (const subnetKey of table.associatedSubnetKeys || []) {
          if (!subnetByKey.has(subnetKey)) {
            return `${tableLabel}: an associated subnet does not belong to this VPC.`
          }
          if (associatedSubnetKeys.has(subnetKey)) {
            return `${tableLabel}: a subnet cannot be associated with multiple route tables.`
          }
          associatedSubnetKeys.add(subnetKey)
        }
      }

      for (const [subnetIndex, subnet] of subnetList.entries()) {
        if (subnet.subnetType !== 'public') continue
        const associatedTable = routeTables.find((table) =>
          (table.associatedSubnetKeys || []).includes(subnet.resourceKey)
        )
        const hasPublicDefaultRoute = (associatedTable?.routes || []).some(
          (route) =>
            route.destinationCidr === '0.0.0.0/0' &&
            route.targetType === 'internet_gateway'
        )
        if (!hasPublicDefaultRoute) {
          return `${label}, subnet ${subnetIndex + 1}: associate this public subnet with a route table containing a 0.0.0.0/0 Internet Gateway route.`
        }
      }
    }

    if (hasPublicSubnet && !hasInternetGatewayRoute) {
      return `${label}: public subnets require an Internet Gateway route.`
    }
    if (hasNatGatewayRoute && (!hasPublicSubnet || !hasInternetGatewayRoute)) {
      return `${label}: NAT requires a public subnet and an Internet Gateway route.`
    }

    vpcs.set(resource.resourceKey, resource)

  }

  for (const [index, resource] of resources.entries()) {

    if (resource.service !== 'EC2') continue

    const label = `Resource ${index + 1}`

    const config = resource.ec2Configuration

    const network = config.network
    const ec2Region = String(resource.region || '').trim()
    if (!/^[a-z]{2}(?:-gov)?-[a-z]+-\d+$/.test(ec2Region)) {
      return `${label}: select a valid AWS Region.`
    }

    if (!instanceTypes.some(

      (item) => item.value === resource.instanceType

    )) {

      return `${label}: select an EC2 instance type.`

    }

    const operatingSystem = String(resource.operatingSystem || '').trim()
    const operatingSystemType = String(
      config.operatingSystemType || resource.operatingSystemType || ''
    ).trim()
    const operatingSystemTypes = {
      Linux: [
        'Ubuntu 22.04 LTS',
        'Ubuntu 24.04 LTS',
        'Kali Linux',
        'Amazon Linux 2023',
        'Amazon Linux 2'
      ],
      Windows: [
        'Windows 10',
        'Windows 11',
        'Windows Server 2019',
        'Windows Server 2022',
        'Windows Server 2025'
      ]
    }

    if (!['Linux', 'Windows'].includes(operatingSystem)) {
      return `${label}: select an Operating System.`
    }

    if (!operatingSystemTypes[operatingSystem].includes(operatingSystemType)) {
      return `${label}: select a valid OS Type for ${operatingSystem}.`
    }

    if (!['gp3', 'gp2', 'standard'].includes(String(resource.storageType || '').trim())) {
      return `${label}: select a valid Root EBS Type.`
    }

    if (

      !Number.isInteger(Number(resource.quantity)) ||

      Number(resource.quantity) < 1 ||

      Number(resource.quantity) > 100

    ) {

      return `${label}: quantity must be between 1 and 100.`

    }

    if (

      !Number.isInteger(Number(resource.storage)) ||

      Number(resource.storage) < 1

    ) {

      return `${label}: enter a valid root EBS storage size.`

    }

    if (!['bom', 'existing'].includes(String(network.vpcSource || '').trim())) {
      return `${label}: select a VPC Source.`
    }

    if (!['existing', 'new'].includes(String(network.securityGroupMode || '').trim())) {
      return `${label}: select a Security Group Configuration.`
    }

    if (network.vpcSource === 'bom') {

      const vpc = vpcs.get(network.vpcResourceKey)

      const subnet = subnets.get(network.subnetResourceKey)

      if (!vpc) {
        return `${label}: select a VPC resource in this BOM.`
      }

      if (ec2Region !== vpc.region) {
        return `${label}: EC2 must use the same AWS Region (${vpc.region}) as its selected BOM VPC.`
      }

      if (!subnet || subnet.vpcKey !== network.vpcResourceKey) {

        return `${label}: select a subnet belonging to that VPC.`

      }

      if (

        subnet.type === 'private' &&

        network.associatePublicIpAddress

      ) {

        return `${label}: public IP is disabled for private subnets.`

      }

    } else {

      if (!awsId(network.vpcId, 'vpc')) {

        return `${label}: enter an existing VPC ID.`

      }

      if (!awsId(network.subnetId, 'subnet')) {

        return `${label}: enter an existing subnet ID.`

      }

    }

    if (network.securityGroupMode === 'new') {

      const securityGroup = network.securityGroup || {}

      if (!/^[A-Za-z0-9._-]{1,255}$/.test(securityGroup.name || '')) {

        return `${label}: enter a valid security group name (letters, numbers, dots, underscores or hyphens).`

      }

      if (!String(securityGroup.description || '').trim()) {

        return `${label}: enter a security group description.`

      }

      for (const [direction, rules] of [

        ['inbound', securityGroup.ingressRules || []],

        ['outbound', securityGroup.egressRules || []]

      ]) {

        for (const [ruleIndex, rule] of rules.entries()) {

          const ruleLabel = `${label}: ${direction} rule ${ruleIndex + 1}`

          if (!rule.protocol || !String(rule.cidr || '').trim()) {

            return `${ruleLabel}: select a protocol and enter a CIDR destination/source.`

          }

          if (rule.protocol === 'tcp' || rule.protocol === 'udp') {

            const fromPort = Number(rule.fromPort)

            const toPort = Number(rule.toPort)

            if (

              !Number.isInteger(fromPort) ||

              !Number.isInteger(toPort) ||

              fromPort < 1 ||

              toPort > 65535 ||

              fromPort > toPort

            ) {

              return `${ruleLabel}: enter a valid port range between 1 and 65535.`

            }

          }

          if (!parseCidr(rule.cidr)) {

            return `${ruleLabel}: enter a valid IPv4 CIDR.`

          }

        }

      }

    } else if (network.securityGroupMode === 'existing') {

      const securityGroupIds = (network.securityGroupIds || []).filter(Boolean)

      if (securityGroupIds.length === 0) {
        return `${label}: enter at least one existing security group ID.`
      }

      if (securityGroupIds.some((id) => !awsId(id, 'sg'))) {
        return `${label}: enter valid security group IDs.`
      }

    }

    if (

      config.instanceProfileMode === 'existing' &&

      !/^[A-Za-z0-9+=,.@_-]+$/.test(

        config.instanceProfileName

      )

    ) {

      return `${label}: enter a valid IAM instance profile name.`

    }

  }

  return ''

}

function Field({ label, children }) {

  return (

    <div className="user-form-field">

      <label>{label}</label>

      {children}

    </div>

  )

}

function UserDashboard() {

  const navigate = useNavigate()

  const pricingRequest = useRef(0)

  const [user, setUser] = useState(null)

  const [boms, setBoms] = useState([])

  const [loading, setLoading] = useState(true)

  const [message, setMessage] = useState('')

  const [search, setSearch] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [formPage, setFormPage] = useState(1)

  const [submitting, setSubmitting] = useState(false)

  const [editingBomId, setEditingBomId] = useState(null)

  const [cloudProvider, setCloudProvider] = useState('')

  const [projectName, setProjectName] = useState('')

  const [environment, setEnvironment] = useState('')

  const [justification, setJustification] = useState('')

  const [regions, setRegions] = useState([])

  const [azState, setAzState] = useState({
    region: '',
    zones: [],
    error: ''
  })

  const [instanceTypes, setInstanceTypes] = useState([])

  const [masterDataLoading, setMasterDataLoading] = useState(false)

  const [resources, setResources] = useState([newBlankResource()])

  const [addedResourceKeys, setAddedResourceKeys] = useState([])

  const [activeIndex, setActiveIndex] = useState(0)

  const [pricingState, setPricingState] = useState({
    key: '',
    status: 'Idle',
    data: null,
    message: ''
  })

  const active = resources[activeIndex]

  const isEc2 = active?.service === 'EC2'

  const isVpc = active?.service === 'VPC'
  const isRouteTable = active?.service === 'ROUTE_TABLE'

  const vpcOptions = resources.filter(

    (item) =>

      item.service === 'VPC'

  )

  const selectedVpc = vpcOptions.find(

    (item) =>

      item.resourceKey ===

      active?.ec2Configuration?.network?.vpcResourceKey

  )

  const selectedRouteTableVpc = vpcOptions.find(
    (item) => item.resourceKey === active?.routeTableVpcResourceKey
  )

  const routeTableSubnets = selectedRouteTableVpc
    ? selectedRouteTableVpc.vpcConfiguration?.mode === 'existing'
      ? [
          ...(selectedRouteTableVpc.vpcConfiguration.existingSubnets || []),
          ...(selectedRouteTableVpc.vpcConfiguration.createdSubnets || [])
        ]
      : selectedRouteTableVpc.vpcConfiguration?.subnets || []
    : []

  const activeVpcSource = active?.ec2Configuration?.network?.vpcSource || ''

  const activeVpcRegion = isVpc
    ? active?.region || ''
    : isEc2 && activeVpcSource === 'bom'
      ? selectedVpc?.region || ''
      : ''

  const canLoadAvailabilityZones = Boolean(
    showForm && cloudProvider === 'aws' && activeVpcRegion
  )

  const azMatchesCurrentRegion =
    canLoadAvailabilityZones && azState.region === activeVpcRegion

  const availabilityZones = azMatchesCurrentRegion ? azState.zones : []

  const availabilityZonesError = azMatchesCurrentRegion ? azState.error : ''

  const availabilityZonesLoading =
    canLoadAvailabilityZones && azState.region !== activeVpcRegion

  const effectiveEc2Region =
    active?.region || (activeVpcSource === 'bom' ? selectedVpc?.region || '' : '')

  const activeInstanceType = active?.instanceType || ''
  const activeOperatingSystem = active?.operatingSystem || ''
  const activeQuantity = active?.quantity
  const activeStorage = active?.storage
  const activeStorageType = active?.storageType || ''

  const canEstimatePricing = Boolean(
    showForm && isEc2 && effectiveEc2Region && activeInstanceType
  )

  const pricingKey = canEstimatePricing
    ? JSON.stringify({
        activeIndex,
        cloudProvider,
        region: effectiveEc2Region,
        instanceType: activeInstanceType,
        operatingSystem: activeOperatingSystem,
        quantity: Number(activeQuantity),
        storage: Number(activeStorage),
        storageType: activeStorageType
      })
    : ''

  const pricing = !canEstimatePricing
    ? { status: 'Idle', data: null, message: '' }
    : pricingState.key === pricingKey
      ? pricingState
      : { status: 'Loading', data: null, message: '' }

  const selectedSubnets = selectedVpc
    ? selectedVpc.vpcConfiguration?.mode === 'existing'
      ? [
          ...(selectedVpc.vpcConfiguration.existingSubnets || []).map((subnet, index) => ({
            resourceKey: subnet.resourceKey,
            name: subnet.name || `Existing subnet ${index + 1}`,
            subnetType: subnet.subnetType || 'private',
            ipv4Cidr: subnet.ipv4Cidr || ''
          })),
          ...(selectedVpc.vpcConfiguration.createdSubnets || []).map((subnet, index) => ({
            ...subnet,
            name: subnet.name || `New subnet ${index + 1}`
          }))
        ]
      : selectedVpc.vpcConfiguration?.subnets || []
    : []

  const cpuOptions = [...new Set(

    instanceTypes.map((item) => Number(item.cpu))

      .filter((value) => value > 0)

  )].sort((a, b) => a - b)

  const ramOptions = [...new Set(

    instanceTypes.map((item) => Number(item.ram))

      .filter((value) => value > 0)

  )].sort((a, b) => a - b)

  const filteredMatchingInstances = instanceTypes.filter((item) =>

    (!active?.cpu || Number(item.cpu) === Number(active.cpu)) &&

    (!active?.ram || Number(item.ram) === Number(active.ram))

  )

  const matchingInstances = filteredMatchingInstances

  function updateActive(changes) {

    setResources((previous) =>

      previous.map((item, index) =>

        index === activeIndex ? { ...item, ...changes } : item

      )

    )

  }

  function updateVpc(changes) {

    updateActive({

      vpcConfiguration: {

        ...active.vpcConfiguration,

        ...changes

      }

    })

  }

  function updateRouteTablesForVpc(vpcResourceKey, routeTables) {
    const hasInternetGatewayRoute = routeTables.some((table) =>
      (table.routes || []).some((route) => route.targetType === 'internet_gateway')
    )
    const hasNatGatewayRoute = routeTables.some((table) =>
      (table.routes || []).some((route) => route.targetType === 'nat_gateway')
    )

    setResources((previous) =>
      previous.map((item) =>
        item.resourceKey === vpcResourceKey && item.service === 'VPC'
          ? {
              ...item,
              vpcConfiguration: {
                ...item.vpcConfiguration,
                routeTables,
                createInternetGateway: hasInternetGatewayRoute,
                natGatewayMode: hasNatGatewayRoute ? 'single' : 'none'
              }
            }
          : item
      )
    )
  }

  function updateEc2(changes) {

    updateActive({

      ec2Configuration: {

        ...active.ec2Configuration,

        ...changes

      }

    })

  }

  function updateEc2Network(changes) {

    updateEc2({

      network: {

        ...active.ec2Configuration.network,

        ...changes

      }

    })

  }

  function updateSubnet(index, changes) {
    const currentSubnets = active.vpcConfiguration.subnets || []
    const currentSubnet = currentSubnets[index]
    let updatedSubnet = { ...currentSubnet, ...changes }

    if (Object.prototype.hasOwnProperty.call(changes, 'usableIpCount')) {
      const requested = changes.usableIpCount
      const prefix = prefixForAddressCapacity(requested, parseCidr(active.vpcConfiguration.ipv4Cidr)?.prefix)

      if (prefix) {
        const ipv4Cidr = allocateSubnetCidr(
          active.vpcConfiguration.ipv4Cidr,
          currentSubnets,
          prefix,
          index
        )
        updatedSubnet = {
          ...updatedSubnet,
          ipv4Cidr
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(changes, 'ipv4Cidr')) {
      updatedSubnet.usableIpCount = ipv4AddressesForCidr(changes.ipv4Cidr)
    }

    updateVpc({
      subnets: currentSubnets.map((item, itemIndex) =>
        itemIndex === index ? updatedSubnet : item
      )
    })
  }

  function updateCreatedSubnet(index, changes) {
    const currentSubnets = active.vpcConfiguration.createdSubnets || []
    updateVpc({
      createdSubnets: currentSubnets.map((subnet, subnetIndex) =>
        subnetIndex === index ? { ...subnet, ...changes } : subnet
      )
    })
  }

  function selectService(service) {
    const resourceKey = active.resourceKey

    const next = service === 'VPC'
      ? newVpc()
      : service === 'EC2'
        ? newEc2()
        : service === 'ROUTE_TABLE'
          ? {
              ...newBlankResource(),
              service: 'ROUTE_TABLE',
              routeTableVpcResourceKey: vpcOptions[0]?.resourceKey || ''
            }
          : newBlankResource()

    updateActive({
      ...next,
      resourceKey
    })
  }

  function updatePreference(field, value) {

    const updated = { ...active, [field]: value }

    const matches = instanceTypes.filter((item) =>

      (!updated.cpu || Number(item.cpu) === Number(updated.cpu)) &&

      (!updated.ram || Number(item.ram) === Number(updated.ram))

    )

    const instanceType = matches[0]?.value || ''

    updateActive({

      [field]: value,

      instanceType,

      ec2Configuration: {

        ...active.ec2Configuration,

        instanceType

      }

    })

  }


  const loadBoms = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/bom/my`, {
        headers: authHeaders()
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load BOMs.')
      }

      setBoms(Array.isArray(data) ? data : [])
    } catch (error) {
      setMessage(error.message)
    }
  }, [])

  const loadMasterData = useCallback(async (provider = 'aws') => {
    setMasterDataLoading(true)
    try {
      const [regionsResponse, instanceResponse] = await Promise.all([
        fetch(`${API}/api/master-data/regions`, {
          headers: authHeaders(),
          cache: 'no-store'
        }),
        fetch(`${API}/api/master-data/category/instanceType?cloudProvider=${provider}`, {
          headers: authHeaders(),
          cache: 'no-store'
        })
      ])
      const [regionsData, instanceData] = await Promise.all([
        regionsResponse.json(),
        instanceResponse.json()
      ])
      if (!instanceResponse.ok) {
        throw new Error(instanceData.message || 'Unable to load EC2 instance types.')
      }
      setInstanceTypes((instanceData.masterData || []).filter(
        (item) => item.cloudProvider === provider
      ))
      if (!regionsResponse.ok) {
        setRegions([])
        throw new Error(regionsData.message || 'Unable to load AWS Regions.')
      }
      setRegions(Array.isArray(regionsData.regions) ? regionsData.regions : [])
    } catch (error) {
      setMessage(error.message)
      setRegions([])
    } finally {
      setMasterDataLoading(false)
    }
  }, [])

  useEffect(() => {
    async function initialize() {
      const token = localStorage.getItem('token')

      if (!token) {
        navigate('/', { replace: true })
        return
      }

      try {
        const response = await fetch(
          `${API}/api/auth/profile`,
          { headers: authHeaders() }
        )

        const data = await response.json()

        if (!response.ok || data.user?.role !== 'user') {
          localStorage.removeItem('token')
          navigate('/', { replace: true })
          return
        }

        setUser(data.user)

        await Promise.all([
          loadBoms(),
          loadMasterData('aws')
        ])
      } catch (error) {
        setMessage(error.message)
      } finally {
        setLoading(false)
      }
    }

    initialize()
  }, [loadBoms, loadMasterData, navigate])

  useEffect(() => {
    if (!canLoadAvailabilityZones) {
      return
    }
    const controller = new AbortController()
    async function loadAvailabilityZones() {
      try {
        const response = await fetch(
          `${API}/api/master-data/availability-zones?region=${encodeURIComponent(activeVpcRegion)}`,
          {
            headers: authHeaders(),
            cache: 'no-store',
            signal: controller.signal
          }
        )
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.message || 'Unable to load AWS Availability Zones.')
        }
        if (!controller.signal.aborted) {
          setAzState({
            region: activeVpcRegion,
            zones: Array.isArray(data.availabilityZones) ? data.availabilityZones : [],
            error: ''
          })
        }
      } catch (error) {
        if (error.name !== 'AbortError' && !controller.signal.aborted) {
          setAzState({
            region: activeVpcRegion,
            zones: [],
            error: error.message || 'Unable to load AWS Availability Zones.'
          })
        }
      }
    }
    loadAvailabilityZones()
    return () => controller.abort()
  }, [canLoadAvailabilityZones, activeVpcRegion])

  useEffect(() => {
    const requestId = ++pricingRequest.current

    if (!canEstimatePricing) {
      return
    }

    const controller = new AbortController()

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `${API}/api/pricing/estimate`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              cloudProvider,
              region: effectiveEc2Region,
              instanceType: activeInstanceType,
              operatingSystem: activeOperatingSystem,
              quantity: Number(activeQuantity),
              storage: Number(activeStorage),
              storageType: activeStorageType
            }),
            signal: controller.signal
          }
        )

        const data = await response.json()

        if (requestId !== pricingRequest.current) return

        setPricingState({
          key: pricingKey,
          status: response.ok &&
            data.status === 'Available'
              ? 'Available'
              : 'Unavailable',
          data: response.ok ? data : null,
          message: data.message || ''
        })
      } catch (error) {
        if (error.name !== 'AbortError' && requestId === pricingRequest.current) {
          setPricingState({
            key: pricingKey,
            status: 'Unavailable',
            data: null,
            message: 'Pricing service unavailable.'
          })
        }
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    canEstimatePricing,
    pricingKey,
    cloudProvider,
    effectiveEc2Region,
    activeInstanceType,
    activeOperatingSystem,
    activeQuantity,
    activeStorage,
    activeStorageType
  ])

  function resetForm() {
    setFormPage(1)

    setCloudProvider('')

    setProjectName('')

    setEnvironment('')

    setJustification('')

    setResources([newBlankResource()])

    setAddedResourceKeys([])

    setActiveIndex(0)

    setEditingBomId(null)

    setAzState({ region: '', zones: [], error: '' })

    setPricingState({ key: '', status: 'Idle', data: null, message: '' })

    setMessage('')

  }

    async function editBom(bom) {

    resetForm()

    const savedResources = (bom.resources || []).map(

      (resource) => {

        if (resource.service === 'VPC') {

          const defaults = newVpc()

          return {

            ...defaults,

            ...resource,

            region: resource.region || bom.region || '',

            vpcConfiguration: {

              ...defaults.vpcConfiguration,

              ...resource.vpcConfiguration,

              routeTables: (resource.vpcConfiguration?.routeTables || []).map((table) => ({
                ...table,
                routes: (table.routes || []).map((route) => ({ ...route })),
                associatedSubnetKeys: [...(table.associatedSubnetKeys || [])],
                associatedSubnetIds: [...(table.associatedSubnetIds || [])]
              })),

              subnets: (resource.vpcConfiguration?.subnets || defaults.vpcConfiguration.subnets).map((subnet) => ({
                ...subnet,
                usableIpCount: subnet.usableIpCount ?? 0
              })),

              existingSubnets: (resource.vpcConfiguration?.existingSubnets || defaults.vpcConfiguration.existingSubnets).map((subnet) => ({
                ...subnet,
                ipv4Cidr: subnet.ipv4Cidr || ''
              })),

              createdSubnets: (resource.vpcConfiguration?.createdSubnets || []).map((subnet) => ({
                ...subnet,
                usableIpCount: subnet.usableIpCount ?? 0
              }))

            }

          }

        }

        if (resource.service === 'EC2') {

          const defaults = newEc2()

          return {

            ...defaults,

            ...resource,

            region: resource.region || bom.region || '',

            ec2Configuration: {

              ...defaults.ec2Configuration,

              ...resource.ec2Configuration,

              operatingSystemType: resource.ec2Configuration?.operatingSystemType || resource.operatingSystemType || '',

              network: {

                ...defaults.ec2Configuration.network,

                ...resource.ec2Configuration?.network

              }

            }

          }

        }

        return resource

      }

    )

    setProjectName(bom.projectName || '')

    setEnvironment(bom.environment || 'Development')

    setJustification(bom.justification || '')

    setCloudProvider(bom.cloudProvider || 'aws')

    setResources(savedResources.length

      ? savedResources

      : [newBlankResource()]

    )

    setAddedResourceKeys(savedResources.map((resource) => resource.resourceKey))

    setActiveIndex(-1)

    setEditingBomId(bom._id)

    setShowForm(true)

    await loadMasterData(bom.cloudProvider || 'aws')

    window.scrollTo({ top: 0, behavior: 'smooth' })

  }

  function buildPayload() {

    return {

      cloudProvider,

      projectName: projectName.trim(),

      environment,

      region: resources.find((item) =>
        addedResourceKeys.includes(item.resourceKey) &&
        ['VPC', 'EC2'].includes(item.service) &&
        item.region
      )?.region || '',

      justification: justification.trim(),

      resources: resources.filter((item) => addedResourceKeys.includes(item.resourceKey) && ['VPC', 'EC2'].includes(item.service)).map((item) => {

        if (item.service === 'VPC') {

          return {

            resourceKey: item.resourceKey,

            region: item.region,

            resourceName: item.vpcConfiguration?.name || item.vpcConfiguration?.existingVpcId || item.resourceName || 'VPC',

            service: 'VPC',

            vpcConfiguration: item.vpcConfiguration

          }

        }

        const instance = instanceTypes.find(

          (entry) => entry.value === item.instanceType

        )

        return {

          resourceKey: item.resourceKey,

          region: item.region || (item.ec2Configuration?.network?.vpcSource === 'bom'
            ? resources.find((candidate) => candidate.resourceKey === item.ec2Configuration.network.vpcResourceKey)?.region
            : ''),

          resourceName: item.resourceName,

          service: 'EC2',

          instanceType: item.instanceType,

          cpu: Number(instance.cpu),

          ram: Number(instance.ram),

          operatingSystem: item.operatingSystem,

          operatingSystemType: item.ec2Configuration.operatingSystemType || item.operatingSystemType || '',

          storage: Number(item.storage),

          storageType: item.storageType,

          quantity: Number(item.quantity),

          ec2Configuration: {

            ...item.ec2Configuration,

            instanceName:

              item.ec2Configuration.instanceName ||

              item.resourceName,

            instanceType: item.instanceType,

            operatingSystem: item.operatingSystem,

            operatingSystemType: item.ec2Configuration.operatingSystemType || item.operatingSystemType || '',

            quantity: Number(item.quantity)

          },

          ebsVolumes: []

        }

      })

    }

  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return

    setMessage('')

    try {
      if (!cloudProvider) {
        throw new Error('Please select a Cloud Provider.')
      }

      if (cloudProvider !== 'aws') {
        throw new Error('Only AWS BOM submission is enabled.')
      }

      const missingProjectInformation = []
      if (!projectName.trim()) missingProjectInformation.push('Project Name')
      if (!environment) missingProjectInformation.push('Environment')
      if (!justification.trim()) missingProjectInformation.push('Justification')

      if (missingProjectInformation.length > 0) {
        throw new Error(`Please complete the following required field${missingProjectInformation.length > 1 ? 's' : ''}: ${missingProjectInformation.join(', ')}.`)
      }

      const configuredResources = resources.filter(
        (item) => addedResourceKeys.includes(item.resourceKey) && ['VPC', 'EC2'].includes(item.service)
      )

      if (configuredResources.length === 0) {
        throw new Error('Add at least one configured VPC or EC2 resource before submitting the BOM.')
      }

      const validationError = validateResources(
        configuredResources,
        instanceTypes
      )

      if (validationError) {
        throw new Error(validationError)
      }

      setSubmitting(true)
      const editing = Boolean(editingBomId)
      const response = await fetch(
        editing
          ? `${API}/api/bom/${editingBomId}/resubmit`
          : `${API}/api/bom`,
        {
          method: editing ? 'PUT' : 'POST',
          headers: {
            ...authHeaders(),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(buildPayload())
        }
      )

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.message || 'BOM submission failed.')
      }

      const ticketId = data.bom?.ticketId
      resetForm()
      setShowForm(false)
      await loadBoms()
      setMessage(
        editing
          ? 'BOM updated and resubmitted successfully.'
          : `BOM submitted successfully. Ticket: ${ticketId || 'created'}`
      )
    } catch (error) {
      setMessage(error?.message || 'BOM submission failed. Check that the backend is running and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function renderVpcForm() {

    const config = active.vpcConfiguration

    return (

      <>

        <div className="user-form-section-title">

          Amazon VPC Configuration

        </div>

        <div className="user-form-grid">

          <Field label="AWS Region *">
            <select
              value={active.region || ''}
              onChange={(e) => updateActive({
                region: e.target.value,
                vpcConfiguration: {
                  ...active.vpcConfiguration,
                  subnets: (active.vpcConfiguration.subnets || []).map((subnet) => ({
                    ...subnet,
                    availabilityZone: ''
                  })),
                  createdSubnets: (active.vpcConfiguration.createdSubnets || []).map((subnet) => ({
                    ...subnet,
                    availabilityZone: ''
                  }))
                }
              })}
              disabled={masterDataLoading}
              required
            >
              <option value="">Select AWS Region</option>
              {regions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.name} ({item.value})
                </option>
              ))}
            </select>
          </Field>

          <Field label="VPC Option *">

            <select

              value={config.mode}

              onChange={(e) =>

                updateVpc({ mode: e.target.value })

              }

            >

              <option value="">Select VPC Option</option>

              <option value="new">Create New VPC</option>

              <option value="existing">Reference Existing VPC</option>

            </select>

          </Field>

          {config.mode === 'existing' ? (

            <>
              <Field label="Existing VPC ID *">
                <input
                  value={config.existingVpcId}
                  onChange={(e) => updateVpc({ existingVpcId: e.target.value })}
                  placeholder="vpc-0123456789abcdef0"
                />
              </Field>
              <Field label="Existing VPC CIDR * (Required when creating new subnets)">
                <input
                  value={config.existingVpcCidr || ''}
                  onChange={(e) => updateVpc({ existingVpcCidr: e.target.value })}
                  placeholder="10.0.0.0/16"
                />
                <small>Enter the IPv4 CIDR assigned to the existing VPC so new subnet ranges can be validated.</small>
              </Field>
              <div className="user-form-field existing-subnets-section" style={{ gridColumn: '1 / -1' }}>
                <label>Create New Subnets Inside This VPC</label>
                <p>
                  These subnets will be created by Terraform inside the existing VPC. Enter CIDRs that are inside the VPC and do not overlap with any existing subnet. They will use the VPC's existing main route table by default.
                </p>

                <div className="existing-subnets-list">
                  {(config.createdSubnets || []).map((subnet, index) => (
                    <div className="existing-subnet-item" key={subnet.resourceKey || index}>
                      <div className="user-form-grid">
                        <Field label={`New Subnet ${index + 1} Name *`}>
                          <input
                            value={subnet.name || ''}
                            onChange={(e) => updateCreatedSubnet(index, { name: e.target.value })}
                            placeholder="app-private-subnet"
                          />
                        </Field>

                        <Field label={`New Subnet ${index + 1} CIDR *`}>
                          <input
                            value={subnet.ipv4Cidr || ''}
                            onChange={(e) => updateCreatedSubnet(index, { ipv4Cidr: e.target.value })}
                            placeholder="10.0.3.0/24"
                          />
                        </Field>

                        <Field label="Subnet Type *">
                          <select
                            value={subnet.subnetType || 'private'}
                            onChange={(e) => updateCreatedSubnet(index, {
                              subnetType: e.target.value,
                              mapPublicIpOnLaunch: e.target.value === 'public' ? subnet.mapPublicIpOnLaunch === true : false
                            })}
                          >
                            <option value="public">Public</option>
                            <option value="private">Private</option>
                          </select>
                        </Field>

                        <Field label="Availability Zone *">
                          <select
                            value={subnet.availabilityZone || ''}
                            onChange={(e) => updateCreatedSubnet(index, { availabilityZone: e.target.value })}
                            disabled={availabilityZonesLoading || availabilityZones.length === 0}
                          >
                            <option value="">
                              {availabilityZonesLoading
                                ? 'Loading Availability Zones...'
                                : availabilityZones.length
                                  ? 'Select Availability Zone'
                                  : 'No Availability Zones available'}
                            </option>
                            {subnet.availabilityZone &&
                              !availabilityZones.some((zone) => zone.zoneName === subnet.availabilityZone) && (
                                <option value={subnet.availabilityZone}>
                                  {subnet.availabilityZone} (saved value)
                                </option>
                              )}
                            {availabilityZones.map((zone) => (
                              <option key={zone.zoneName} value={zone.zoneName}>
                                {zone.zoneName}
                              </option>
                            ))}
                          </select>
                          {availabilityZonesError ? (
                            <small style={{ color: 'var(--danger-text)' }}>{availabilityZonesError}</small>
                          ) : null}
                        </Field>

                        {subnet.subnetType === 'public' && (
                          <Field label="Assign Public IPv4 on Launch">
                            <select
                              value={subnet.mapPublicIpOnLaunch ? 'yes' : 'no'}
                              onChange={(e) => updateCreatedSubnet(index, {
                                mapPublicIpOnLaunch: e.target.value === 'yes'
                              })}
                            >
                              <option value="no">No</option>
                              <option value="yes">Yes</option>
                            </select>
                          </Field>
                        )}
                      </div>

                      <div className="existing-subnet-item-actions">
                        <button
                          type="button"
                          className="existing-subnet-remove"
                          onClick={() => updateVpc({
                            createdSubnets: (config.createdSubnets || []).filter((_, subnetIndex) => subnetIndex !== index)
                          })}
                        >
                          <span className="existing-subnet-button-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="m19 6-1 14H6L5 6" />
                              <path d="M10 11v5M14 11v5" />
                            </svg>
                          </span>
                          Remove new subnet
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="existing-subnet-add"
                  onClick={() => updateVpc({
                    createdSubnets: [
                      ...(config.createdSubnets || []),
                      newSubnet('private')
                    ]
                  })}
                >
                  <span className="existing-subnet-button-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                  Add new subnet
                </button>
              </div>

            </>

          ) : (

            <>

              <Field label="VPC Name *">

                <input

                  value={config.name}

                  onChange={(e) =>

                    updateVpc({ name: e.target.value })

                  }

                  placeholder="my-vpc"

                  required

                />

              </Field>

                            <Field label="IPv4 CIDR Prefix *">

                <select

                  value={String(config.ipv4Cidr || '10.0.0.0/16').split('/')[1] || '16'}

                  onChange={(e) =>

                    updateVpc({ ipv4Cidr: `10.0.0.0/${e.target.value}` })

                  }

                  required

                >

                  {CIDR_PREFIXES.map((prefix) => (

                    <option key={prefix} value={prefix}>/{prefix}</option>

                  ))}

                </select>

                <small>Network address is generated automatically. AWS VPCs support /16 through /28.</small>

              </Field>




            </>

          )}

        </div>

        {config.mode === 'new' && (

          <>

            <div className="user-form-section-title">

              Subnet Configuration

            </div>

            <p>

              Choose how many subnets to create and how they should be configured.

              Each subnet must have a non-overlapping CIDR within the VPC.

            </p>

            <div className="user-form-grid">

              <Field label="Number of subnets *">

                <select

                  required

                  value={config.subnetCount || ''}

                  onChange={(e) => {

                    const count = Number(e.target.value)

                    const currentMode = config.subnetConfiguration || ''

                    const nextSubnets = Array.from({ length: count }, (_, index) => {

                      const existing = config.subnets[index]

                      const subnetType = currentMode === 'public'

                        ? 'public'

                        : currentMode === 'private'

                          ? 'private'

                          : currentMode === 'public-private'

                            ? index % 2 === 0 ? 'public' : 'private'

                            : existing?.subnetType || ''

                      return existing

                        ? { ...existing, subnetType }

                        : {

                            ...newSubnet(subnetType),

                            availabilityZone: availabilityZones[index % (availabilityZones.length || 1)]?.zoneName || ''

                          }

                    })

                    updateVpc({

                      subnetCount: String(count),

                      subnetConfiguration: currentMode,

                      subnets: nextSubnets,

                      createInternetGateway: currentMode !== 'private' || config.createInternetGateway

                    })

                  }}

                >

                  <option value="">Select number of subnets</option>

                  {[1, 2, 3, 4].map((count) => (

                    <option key={count} value={count}>{count}</option>

                  ))}

                </select>

              </Field>

              <Field label="Subnet configuration *">

                <select

                  required

                  value={config.subnetConfiguration || ''}

                  onChange={(e) => {

                    const mode = e.target.value

                    updateVpc({

                      subnetConfiguration: mode,

                      subnets: config.subnets.map((subnet, index) => ({

                        ...subnet,

                        subnetType: mode === 'public'

                          ? 'public'

                          : mode === 'private'

                            ? 'private'

                            : index % 2 === 0 ? 'public' : 'private',

                        mapPublicIpOnLaunch: false

                      })),

                      createInternetGateway: mode !== 'private' || config.createInternetGateway,

                      natGatewayMode: mode === 'private' ? 'none' : config.natGatewayMode

                    })

                  }}

                >

                  <option value="">Select subnet configuration</option>

                  <option value="public-private">Public and private subnets</option>

                  <option value="public">All public subnets</option>

                  <option value="private">All private subnets</option>

                </select>

              </Field>

            </div>

            <div className="user-form-section-title">

              Subnet details ({config.subnets.length})

            </div>

            {config.subnets.map((subnet, index) => (

              <div

                key={subnet.resourceKey}

                className="user-panel"

                style={{ padding: 18, marginBottom: 16 }}

              >

                <h3>Subnet {index + 1}</h3>

                <div className="user-form-grid">

                  <Field label="Subnet Name *">

                    <input

                      required

                      value={subnet.name}

                      onChange={(e) =>

                        updateSubnet(index, {

                          name: e.target.value

                        })

                      }

                      placeholder={subnet.subnetType === 'private' ? 'private-subnet-a' : 'public-subnet-a'}

                    />

                  </Field>

                  <Field label="Subnet Type *">

                    <select

                      required

                      value={subnet.subnetType || ''}

                      onChange={(e) => {

                        const subnetType = e.target.value

                        const nextSubnets = config.subnets.map((item, itemIndex) =>

                          itemIndex === index

                            ? { ...item, subnetType, mapPublicIpOnLaunch: false }

                            : item

                        )

                        const hasPublicSubnet = nextSubnets.some((item) => item.subnetType === 'public')

                        const hasPrivateSubnet = nextSubnets.some((item) => item.subnetType === 'private')

                        updateVpc({

                          subnets: nextSubnets,

                          subnetConfiguration: hasPublicSubnet && hasPrivateSubnet

                            ? 'public-private'

                            : hasPublicSubnet ? 'public' : 'private',

                          createInternetGateway: hasPublicSubnet || config.createInternetGateway,

                          natGatewayMode: hasPublicSubnet ? config.natGatewayMode : 'none'

                        })

                      }}

                    >

                      <option value="">Select subnet type</option>

                      <option value="public">Public</option>

                      <option value="private">Private</option>

                    </select>

                  </Field>

                  <Field label="Availability Zone *">

                    <select
                      value={subnet.availabilityZone || ''}
                      onChange={(e) =>
                        updateSubnet(index, {
                          availabilityZone: e.target.value
                        })
                      }
                      disabled={availabilityZonesLoading || availabilityZones.length === 0}
                      required
                    >
                      <option value="">
                        {availabilityZonesLoading
                          ? 'Loading Availability Zones...'
                          : availabilityZones.length
                            ? 'Select Availability Zone'
                            : 'No Availability Zones available'}
                      </option>
                      {subnet.availabilityZone &&
                        !availabilityZones.some((zone) => zone.zoneName === subnet.availabilityZone) && (
                          <option value={subnet.availabilityZone}>
                            {subnet.availabilityZone} (saved value)
                          </option>
                        )}
                      {availabilityZones.map((zone) => (
                        <option key={zone.zoneName} value={zone.zoneName}>
                          {zone.zoneName}
                        </option>
                      ))}
                    </select>
                    {availabilityZonesError ? (
                      <small style={{ color: 'var(--danger-text)' }}>{availabilityZonesError}</small>
                    ) : (
                      <small>
                        Development catalogue only. These are sample zone names, not live AWS account availability.
                      </small>
                    )}

                  </Field>

                  <Field label="Required IPv4 Address Capacity *">

                    <select
                      value={String(
                        subnet.ipv4Cidr
                          ? ipv4AddressesForCidr(subnet.ipv4Cidr)
                          : subnet.usableIpCount || ''
                      )}
                      onChange={(e) =>
                        updateSubnet(index, {
                          usableIpCount: e.target.value
                        })
                      }
                      required
                    >
                      <option value="">Select address capacity</option>
                      {SUBNET_ADDRESS_OPTIONS
                        .filter((option) =>
                          option.prefix >= (parseCidr(config.ipv4Cidr)?.prefix || 16)
                        )
                        .map((option) => (
                          <option key={option.prefix} value={option.addresses}>
                            {option.label}
                          </option>
                        ))}
                    </select>

                    <small>
                      Select the total IPv4 address capacity.
                    </small>

                  </Field>

                  <Field label="Subnet CIDR Prefix *">

                    <select
                      value={String(subnet.ipv4Cidr || '').split('/')[1] || ''}
                      onChange={(e) => {
                        const prefix = Number(e.target.value)
                        const ipv4Cidr = allocateSubnetCidr(
                          config.ipv4Cidr,
                          config.subnets,
                          prefix,
                          index
                        )
                        updateSubnet(index, { ipv4Cidr })
                      }}
                      required
                    >
                      <option value="">Select CIDR Prefix</option>
                      {CIDR_PREFIXES
                        .filter((prefix) => prefix >= (parseCidr(config.ipv4Cidr)?.prefix || 16))
                        .map((prefix) => (
                          <option key={prefix} value={prefix}>/{prefix}</option>
                        ))}
                    </select>

                    <small>
                      Allocated CIDR: {subnet.ipv4Cidr || 'No available CIDR block'}
                      {' · '}
                      {subnet.ipv4Cidr ? `${new Intl.NumberFormat('en-US').format(ipv4AddressesForCidr(subnet.ipv4Cidr))} total IPv4 addresses` : 'IPv4 capacity unavailable'}
                    </small>

                  </Field>



                </div>

              </div>

            ))}

            <div

              className="user-form-grid"

              style={{ marginTop: 20 }}

            >

              <Field label="Internet Gateway">

                <select

                  value={String(config.createInternetGateway)}
                  disabled={(config.routeTables || []).length > 0}

                  onChange={(e) =>

                    updateVpc({

                      createInternetGateway:

                        e.target.value === 'true',

                      natGatewayMode: 'none'

                    })

                  }

                >

                  <option value="false">Do Not Create</option>

                  <option value="true">Create Internet Gateway</option>

                </select>

              </Field>

              <Field label="NAT Gateway">

                <select

                  value={config.natGatewayMode}
                  disabled={!config.createInternetGateway || (config.routeTables || []).length > 0}

                  onChange={(e) =>

                    updateVpc({

                      natGatewayMode: e.target.value

                    })

                  }

                  disabled={!config.createInternetGateway}

                >

                  <option value="none">No NAT Gateway</option>

                  <option value="single">Single NAT Gateway</option>

                </select>

              </Field>

            </div>

            <p style={{ color: 'var(--warning-text)', fontSize: 13 }}>

              NAT gateways and public IPv4 addresses can incur AWS

              charges. VPC creation alone does not imply internet access.

            </p>

          </>

        )}

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="user-primary-btn"
            onClick={() => {
              setAddedResourceKeys((previous) =>
                previous.includes(active.resourceKey) ? previous : [...previous, active.resourceKey]
              )
              setActiveIndex(-1)
            }}
          >
            Save & Collapse Resource
          </button>
        </div>

      </>

    )

  }

  function renderRouteTableForm() {
    const selectedVpcConfig = selectedRouteTableVpc?.vpcConfiguration || {}

    return (
      <>
        <div className="user-form-section-title">
          Route Table Configuration
        </div>
        <div className="user-form-grid">
          <Field label="Select VPC *">
            <select
              value={active.routeTableVpcResourceKey || ''}
              onChange={(e) => updateActive({ routeTableVpcResourceKey: e.target.value })}
              required
            >
              <option value="">Select VPC</option>
              {vpcOptions.map((vpc) => (
                <option key={vpc.resourceKey} value={vpc.resourceKey}>
                  {vpc.vpcConfiguration?.name ||
                    vpc.vpcConfiguration?.existingVpcId ||
                    vpc.resourceName ||
                    vpc.resourceKey}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {!vpcOptions.length ? (
          <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>
            Add a VPC resource first, then return here to configure its route tables.
          </p>
        ) : !selectedRouteTableVpc ? (
          <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>
            Select a VPC to view and configure its route tables.
          </p>
        ) : (
          <RouteTableBuilder
            routeTables={selectedVpcConfig.routeTables || []}
            subnets={routeTableSubnets}
            onChange={(routeTables) =>
              updateRouteTablesForVpc(selectedRouteTableVpc.resourceKey, routeTables)
            }
          />
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="user-primary-btn"
            onClick={() => {
              setAddedResourceKeys((previous) =>
                previous.includes(active.resourceKey) ? previous : [...previous, active.resourceKey]
              )
              setActiveIndex(-1)
            }}
          >
            Save & Collapse Resource
          </button>
        </div>
      </>
    )
  }

  function renderEc2Form() {

    const config = active.ec2Configuration

    const network = config.network

    return (

      <>

        <div className="user-form-section-title">

          Amazon EC2 Configuration

        </div>

        <div className="user-form-grid">

          <Field label="AWS Region *">
            <select
              value={active.region || (network.vpcSource === 'bom' ? selectedVpc?.region || '' : '')}
              onChange={(e) => updateActive({ region: e.target.value })}
              disabled={masterDataLoading || network.vpcSource === 'bom'}
              required
            >
              <option value="">Select AWS Region</option>
              {regions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.name} ({item.value})
                </option>
              ))}
            </select>
            {network.vpcSource === 'bom' && (
              <small>Region is inherited from the selected BOM VPC.</small>
            )}
          </Field>

          <Field label="EC2 Resource Name *">

            <input

              value={active.resourceName}

              onChange={(e) =>

                updateActive({ resourceName: e.target.value })

              }

              placeholder="web-server"

              required

            />

          </Field>

          <Field label="CPU Preference">

            <select

              value={active.cpu}

              onChange={(e) =>

                updatePreference('cpu', e.target.value)

              }

            >

              <option value="">Any CPU</option>

              {cpuOptions.map((value) => (

                <option key={value} value={value}>

                  {value} vCPU

                </option>

              ))}

            </select>

          </Field>

          <Field label="RAM Preference">

            <select

              value={active.ram}

              onChange={(e) =>

                updatePreference('ram', e.target.value)

              }

            >

              <option value="">Any RAM</option>

              {ramOptions.map((value) => (

                <option key={value} value={value}>

                  {value} GB

                </option>

              ))}

            </select>

          </Field>

          <Field label="EC2 Instance Type *">

            <select

              value={active.instanceType}

              onChange={(e) => {

                const value = e.target.value

                updateActive({

                  instanceType: value,

                  ec2Configuration: {

                    ...config,

                    instanceType: value

                  }

                })

              }}

            >

              <option value="">{matchingInstances.length ? 'Select Instance Type' : 'No instances match the selected CPU/RAM preferences'}</option>

              {matchingInstances.map((item) => (

                <option key={item.value} value={item.value}>

                  {item.name} — {item.cpu} vCPU / {item.ram} GB

                </option>

              ))}

            </select>

          </Field>

          <Field label="Operating System *">

            <select

              value={active.operatingSystem || ''}

              onChange={(e) => {

                const operatingSystem = e.target.value

                updateActive({

                  operatingSystem,

                  operatingSystemType: '',

                  ec2Configuration: {

                    ...config,

                    operatingSystem,

                    operatingSystemType: ''

                  }

                })

              }}

              required

            >

              <option value="">Select Operating System</option>

              <option value="Linux">Linux</option>

              <option value="Windows">Windows</option>

            </select>

          </Field>

          <Field label="OS Type *">

            <select

              value={config.operatingSystemType || active.operatingSystemType || ''}

              required

              onChange={(e) => {

                const operatingSystemType = e.target.value

                updateActive({

                  operatingSystemType,

                  ec2Configuration: {

                    ...config,

                    operatingSystemType

                  }

                })

              }}

            >

              <option value="">Select OS Type</option>

              {active.operatingSystem === 'Windows' ? (

                <>

                  <option value="Windows 10">Windows 10</option>

                  <option value="Windows 11">Windows 11</option>

                  <option value="Windows Server 2019">Windows Server 2019</option>

                  <option value="Windows Server 2022">Windows Server 2022</option>

                  <option value="Windows Server 2025">Windows Server 2025</option>

                </>

              ) : (

                <>

                  <option value="Ubuntu 22.04 LTS">Ubuntu 22.04 LTS</option>

                  <option value="Ubuntu 24.04 LTS">Ubuntu 24.04 LTS</option>

                  <option value="Kali Linux">Kali Linux</option>

                  <option value="Amazon Linux 2023">Amazon Linux 2023</option>

                  <option value="Amazon Linux 2">Amazon Linux 2</option>

                </>

              )}

            </select>

            {active.operatingSystem === 'Windows' && ['Windows 10', 'Windows 11'].includes(config.operatingSystemType || active.operatingSystemType) && (

              <small>Windows 10/11 requires an approved custom AMI. Standard AWS Windows Server images are selected automatically.</small>

            )}

          </Field>

          <Field label="EC2 Key Pair Name">

            <input

              value={config.keyPairName}

              onChange={(e) =>

                updateEc2({ keyPairName: e.target.value })

              }

              placeholder="Optional existing key pair"

            />

          </Field>

          <Field label="Root EBS Size (GiB) *">

            <input

              type="number"

              min="1"

              required

              value={active.storage}

              onChange={(e) =>

                updateActive({

                  storage: e.target.value

                })

              }

            />

          </Field>

          <Field label="Root EBS Type *">

            <select

              value={active.storageType || ''}

              required

              onChange={(e) =>

                updateActive({

                  storageType: e.target.value

                })

              }

            >

              <option value="">Select Root EBS Type</option>

              {EBS_TYPES.map(([value, name]) => (

                <option key={value} value={value}>

                  {name}

                </option>

              ))}

            </select>

          </Field>

          <Field label="Quantity *">

            <input

              type="number"

              min="1"

              max="100"

              required

              value={active.quantity ?? ''}

              onChange={(e) =>

                updateActive({

                  quantity: e.target.value

                })

              }

            />

          </Field>

        </div>

        <div className="user-form-section-title">

          EC2 Networking

        </div>

        <p>

          EC2 must use a subnet from a VPC resource in this BOM

          or an existing AWS subnet.

        </p>

        <div className="user-form-grid">

          <Field label="VPC Source *">

            <select

              value={network.vpcSource || ''}

              required

              onChange={(e) =>

                updateEc2Network({

                  vpcSource: e.target.value,

                  vpcResourceKey: '',

                  subnetResourceKey: '',

                  vpcId: '',

                  subnetId: '',

                  associatePublicIpAddress: false

                })

              }

            >

              <option value="">Select VPC Source</option>

              <option value="existing">

                Existing AWS VPC and Subnet

              </option>

              <option value="bom">

                VPC Created in This BOM

              </option>

            </select>

          </Field>

          {network.vpcSource === 'bom' ? (

            <>

              <Field label="Select BOM VPC *">

                <select

                  value={network.vpcResourceKey}

                  onChange={(e) => {
                    const selected = vpcOptions.find((item) => item.resourceKey === e.target.value)
                    updateEc2Network({
                      vpcResourceKey: e.target.value,
                      subnetResourceKey: '',
                      associatePublicIpAddress: false
                    })
                    if (selected?.region) updateActive({ region: selected.region })
                  }}

                >

                  <option value="">Select VPC</option>

                  {vpcOptions.map((vpc) => (

                    <option

                      key={vpc.resourceKey}

                      value={vpc.resourceKey}

                    >

                      {vpc.vpcConfiguration?.name ||

                        vpc.vpcConfiguration?.existingVpcId ||

                        vpc.resourceName ||

                        vpc.resourceKey}

                    </option>

                  ))}

                </select>

              </Field>

              <Field label="Select BOM Subnet *">

                <select

                  value={network.subnetResourceKey}

                  onChange={(e) =>

                    updateEc2Network({

                      subnetResourceKey: e.target.value,

                      associatePublicIpAddress: false

                    })

                  }

                >

                  <option value="">Select Subnet</option>

                  {selectedSubnets.map((subnet) => (

                    <option

                      key={subnet.resourceKey}

                      value={subnet.resourceKey}

                    >

                      {subnet.name || subnet.resourceKey}

                      {' '}({subnet.subnetType})

                    </option>

                  ))}

                </select>

              </Field>

            </>

          ) : (

            <>

              <Field label="Existing VPC ID *">

                <input

                  value={network.vpcId}

                  onChange={(e) =>

                    updateEc2Network({

                      vpcId: e.target.value

                    })

                  }

                  placeholder="vpc-0123456789abcdef0"

                />

              </Field>

              <Field label="Existing Subnet ID *">

                <input

                  value={network.subnetId}

                  onChange={(e) =>

                    updateEc2Network({

                      subnetId: e.target.value

                    })

                  }

                  placeholder="subnet-0123456789abcdef0"

                />

              </Field>

            </>

          )}

          <Field label="Assign Public IPv4">

            <select

              value={String(

                network.associatePublicIpAddress

              )}

              onChange={(e) =>

                updateEc2Network({

                  associatePublicIpAddress:

                    e.target.value === 'true'

                })

              }

              disabled={

                network.vpcSource === 'bom' &&

                selectedSubnets.find(

                  (item) =>

                    item.resourceKey === network.subnetResourceKey

                )?.subnetType === 'private'

              }

            >

              <option value="false">No</option>

              <option value="true">Yes</option>

            </select>

          </Field>

          <Field label="Security Group Configuration *">

            <select

              value={network.securityGroupMode || ''}

              required

              onChange={(e) =>

                updateEc2Network({

                  securityGroupMode: e.target.value,

                  securityGroupIds: e.target.value === 'existing'

                    ? network.securityGroupIds || []

                    : [],

                  securityGroup: network.securityGroup || {

                    name: '',

                    description: '',

                    ingressRules: [],

                    egressRules: []

                  }

                })

              }

            >

              <option value="">Select Security Group Configuration</option>

              <option value="existing">Use Existing Security Group</option>

              <option value="new">Create New Security Group</option>

            </select>

            <small>

              Choose an existing AWS security group or define a new one for this EC2 resource.

            </small>

          </Field>

          {network.securityGroupMode === 'existing' ? (

            <Field label="Existing Security Group IDs">

              <input

                value={(network.securityGroupIds || []).join(', ')}

                onChange={(e) =>

                  updateEc2Network({

                    securityGroupIds: e.target.value

                      .split(',')

                      .map((item) => item.trim())

                      .filter(Boolean)

                  })

                }

                placeholder="sg-0123456789abcdef0"

              />

              <small>

                Enter one or more existing security group IDs, separated by commas.

              </small>

            </Field>

          ) : (

            <div className="user-panel" style={{ gridColumn: '1 / -1', padding: 18 }}>

              <div className="user-form-section-title">New Security Group Details</div>

              <div className="user-form-grid">

                <Field label="Security Group Name *">

                  <input

                    value={network.securityGroup?.name || ''}

                    maxLength="255"

                    onChange={(e) => updateEc2Network({

                      securityGroup: {

                        ...(network.securityGroup || {}),

                        name: e.target.value

                      }

                    })}

                    placeholder="web-application-sg"

                  />

                </Field>

                <Field label="Description *">

                  <input

                    value={network.securityGroup?.description || ''}

                    onChange={(e) => updateEc2Network({

                      securityGroup: {

                        ...(network.securityGroup || {}),

                        description: e.target.value

                      }

                    })}

                    placeholder="Security group for the web application"

                  />

                </Field>

              </div>

              {[

                ['ingressRules', 'Inbound Rules', 'Source'],

                ['egressRules', 'Outbound Rules', 'Destination']

              ].map(([field, title, endpointLabel]) => (

                <div key={field} style={{ marginTop: 18 }}>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>

                    <h3>{title}</h3>

                    <button

                      type="button"

                      className="user-secondary-btn"

                      onClick={() => updateEc2Network({

                        securityGroup: {

                          ...(network.securityGroup || {}),

                          [field]: [

                            ...(network.securityGroup?.[field] || []),

                            {

                              protocol: 'tcp',

                              fromPort: '443',

                              toPort: '443',

                              cidr: '',

                              description: ''

                            }

                          ]

                        }

                      })}

                    >

                      + Add Rule

                    </button>

                  </div>

                  {(network.securityGroup?.[field] || []).length === 0 ? (

                    <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>

                      No {title.toLowerCase()} configured. Add rules to define permitted traffic.

                    </p>

                  ) : null}

                  {(network.securityGroup?.[field] || []).map((rule, ruleIndex) => (

                    <div key={`${field}-${ruleIndex}`} className="user-panel" style={{ padding: 14, marginBottom: 12 }}>

                      <div className="user-form-grid">

                        <Field label="Protocol">

                          <select

                            value={rule.protocol}

                            onChange={(e) => {

                              const nextRules = [...(network.securityGroup?.[field] || [])]

                              nextRules[ruleIndex] = {

                                ...rule,

                                protocol: e.target.value,

                                fromPort: e.target.value === 'tcp' || e.target.value === 'udp' ? '443' : '',

                                toPort: e.target.value === 'tcp' || e.target.value === 'udp' ? '443' : ''

                              }

                              updateEc2Network({ securityGroup: { ...network.securityGroup, [field]: nextRules } })

                            }}

                          >

                            <option value="tcp">TCP</option>

                            <option value="udp">UDP</option>

                            <option value="icmp">ICMP</option>

                            <option value="-1">All traffic</option>

                          </select>

                        </Field>

                        {(rule.protocol === 'tcp' || rule.protocol === 'udp') && (

                          <>

                            <Field label="From Port">

                              <input type="number" min="1" max="65535" value={rule.fromPort} onChange={(e) => {

                                const nextRules = [...(network.securityGroup?.[field] || [])]

                                nextRules[ruleIndex] = { ...rule, fromPort: e.target.value }

                                updateEc2Network({ securityGroup: { ...network.securityGroup, [field]: nextRules } })

                              }} />

                            </Field>

                            <Field label="To Port">

                              <input type="number" min="1" max="65535" value={rule.toPort} onChange={(e) => {

                                const nextRules = [...(network.securityGroup?.[field] || [])]

                                nextRules[ruleIndex] = { ...rule, toPort: e.target.value }

                                updateEc2Network({ securityGroup: { ...network.securityGroup, [field]: nextRules } })

                              }} />

                            </Field>

                          </>

                        )}

                        <Field label={`${endpointLabel} IPv4 CIDR *`}>

                          <input value={rule.cidr} onChange={(e) => {

                            const nextRules = [...(network.securityGroup?.[field] || [])]

                            nextRules[ruleIndex] = { ...rule, cidr: e.target.value }

                            updateEc2Network({ securityGroup: { ...network.securityGroup, [field]: nextRules } })

                          }} placeholder="10.0.0.0/16" />

                        </Field>

                        <Field label="Rule Description">

                          <input value={rule.description || ''} onChange={(e) => {

                            const nextRules = [...(network.securityGroup?.[field] || [])]

                            nextRules[ruleIndex] = { ...rule, description: e.target.value }

                            updateEc2Network({ securityGroup: { ...network.securityGroup, [field]: nextRules } })

                          }} placeholder="Allow application traffic" />

                        </Field>

                      </div>

                      <button type="button" className="user-secondary-btn" style={{ marginTop: 10 }} onClick={() => updateEc2Network({

                        securityGroup: {

                          ...network.securityGroup,

                          [field]: (network.securityGroup?.[field] || []).filter((_, index) => index !== ruleIndex)

                        }

                      })}>

                        Remove Rule

                      </button>

                    </div>

                  ))}

                </div>

              ))}

              <small style={{ display: 'block', marginTop: 12, color: 'var(--text-muted)' }}>

                Use restricted CIDR ranges. Avoid 0.0.0.0/0 for administrative ports such as SSH (22) and RDP (3389).

              </small>

            </div>

          )}

        </div>

        <div className="user-form-section-title">

          IAM Instance Profile

        </div>

        <div className="user-form-grid">

          <Field label="Instance Profile">

            <select

              value={config.instanceProfileMode}

              onChange={(e) =>

                updateEc2({

                  instanceProfileMode: e.target.value

                })

              }

            >

              <option value="none">No Instance Profile</option>

              <option value="existing">

                Attach Existing Instance Profile

              </option>

            </select>

          </Field>

          {config.instanceProfileMode === 'existing' && (

            <Field label="Instance Profile Name *">

              <input

                value={config.instanceProfileName}

                onChange={(e) =>

                  updateEc2({

                    instanceProfileName: e.target.value

                  })

                }

                placeholder="MyEC2InstanceProfile"

              />

            </Field>

          )}

        </div>

        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="user-primary-btn"
            onClick={() => {
              setAddedResourceKeys((previous) =>
                previous.includes(active.resourceKey)
                  ? previous
                  : [...previous, active.resourceKey]
              )
              setActiveIndex(-1)
            }}
          >
            Save & Collapse Resource
          </button>
        </div>

      </>

    )

  }

  const filteredBoms = boms.filter((bom) => {

    const query = search.toLowerCase()

    return [

      bom.ticketId,

      bom.projectName,

      bom.status

    ].some((value) =>

      String(value || '').toLowerCase().includes(query)

    )

  })

  function statusClass(status) {

    if (status === 'Approved') return 'status-approved'

    if (status === 'Pending Review') return 'status-pending'

    if (status === 'Changes Requested') return 'status-changes'

    if (['Rejected', 'Plan Failed'].includes(status)) {

      return 'status-rejected'

    }

    return 'status-neutral'

  }

  if (loading) {
    return (
      <div className="cloudops-loader-shell">
        <div className="cloudops-loader-spinner" />
        <div className="cloudops-loader-text">
          Loading your CloudOps workspace...
        </div>
      </div>
    )
  }

  const pendingCount = boms.filter((bom) => bom.status === 'Pending Review').length
  const approvedCount = boms.filter((bom) => bom.status === 'Approved').length
  const changesCount = boms.filter((bom) => bom.status === 'Changes Requested').length

  const navSections = [
    {
      label: 'Workspace',
      items: [
        {
          id: 'overview',
          label: 'Overview',
          icon: <LayoutGridIcon size={16} />,
          active: !showForm,
          onClick: () => {
            setShowForm(false)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }
        },
        {
          id: 'builder',
          label: editingBomId ? 'Edit BOM' : 'BOM Builder',
          icon: <FilePlusIcon size={16} />,
          active: showForm,
          badge: showForm ? `Step ${formPage}/2` : '',
          onClick: () => {
            setShowForm(true)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }
        },
        {
          id: 'requests',
          label: 'My BOM Requests',
          icon: <ListIcon size={16} />,
          active: false,
          badge: boms.length,
          onClick: () => {
            setShowForm(false)
            setTimeout(() => {
              document.getElementById('my-bom-requests')?.scrollIntoView({ behavior: 'smooth' })
            }, 60)
          }
        }
      ]
    },
    {
      label: 'Cloud Platforms',
      items: [
        {
          id: 'providers',
          label: 'Switch Provider',
          icon: <GlobeIcon size={16} />,
          active: false,
          onClick: () => navigate('/cloud-provider')
        }
      ]
    }
  ]

  return (
    <AppShell
      workspaceName="AWS Console"
      workspaceTag="USER"
      pageTitle={showForm ? (editingBomId ? 'Edit BOM Request' : 'BOM Builder') : 'Overview'}
      user={user}
      navSections={navSections}
      onLogout={() => {
        localStorage.removeItem('token')
        navigate('/', { replace: true })
      }}
      headerActions={
        showForm ? (
          <button
            type="button"
            className="user-topbar-secondary"
            onClick={() => {
              resetForm()
              setShowForm(false)
            }}
          >
            <ArrowLeftIcon size={14} />
            <span>Back to Overview</span>
          </button>
        ) : (
          <button
            type="button"
            className="user-topbar-primary"
            onClick={() => setShowForm(true)}
          >
            <PlusIcon size={14} />
            <span>New BOM</span>
          </button>
        )
      }
    >
      <div className="user-view">
        {!showForm && (
          <>
            <div className="user-welcome">
              <div>
                <h1>Welcome back, {user?.name || 'User'}</h1>
                <p>
                  Configure AWS infrastructure blueprints, estimate monthly EC2
                  costs, and track engineer approvals.
                </p>
              </div>
            </div>

            <div className="user-stats-grid">
              {[
                ['Total Requests', boms.length, <LayersIcon key="total" size={16} />, 'icon-indigo', 'glow-indigo', 'indigo', 'All BOMs', boms.length ? 100 : 0],
                ['Pending Review', pendingCount, <ClockIcon key="pending" size={16} />, 'icon-amber', 'glow-amber', 'amber', 'In queue', boms.length ? (pendingCount / boms.length) * 100 : 0],
                ['Approved', approvedCount, <CheckCircleIcon key="approved" size={16} />, 'icon-emerald', 'glow-emerald', 'emerald', boms.length ? `${Math.round((approvedCount / boms.length) * 100)}%` : '0%', boms.length ? (approvedCount / boms.length) * 100 : 0],
                ['Changes Requested', changesCount, <RefreshIcon key="changes" size={16} />, 'icon-violet', 'glow-violet', 'violet', 'Revisions', boms.length ? (changesCount / boms.length) * 100 : 0]
              ].map(([title, value, icon, color, glow, fill, chip, pct]) => (
                <div className={`user-stat-card ${glow}`} key={title}>
                  <div className="user-stat-top">
                    <span>{title}</span>
                    <span className={`user-stat-icon ${color}`}>
                      {icon}
                    </span>
                  </div>
                  <div className="user-stat-val-row">
                    <div className="user-stat-value">{value}</div>
                    <span className="user-stat-chip">{chip}</span>
                  </div>
                  <div className="kpi-micro-bar">
                    <div className={`kpi-micro-fill ${fill}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            {boms.length > 0 && (() => {
              const rejectedCount = boms.filter(
                (b) => b.status === 'Rejected' || b.status === 'Plan Failed'
              ).length
              return (
                <div className="telemetry-bar-card">
                  <div className="telemetry-bar-top">
                    <span className="telemetry-bar-label">Request Pipeline Overview</span>
                    <div className="telemetry-legend">
                      <span className="telemetry-legend-item">
                        <span className="telemetry-dot emerald" /> Approved <strong>{approvedCount}</strong>
                      </span>
                      <span className="telemetry-legend-item">
                        <span className="telemetry-dot amber" /> Pending <strong>{pendingCount}</strong>
                      </span>
                      <span className="telemetry-legend-item">
                        <span className="telemetry-dot violet" /> Changes <strong>{changesCount}</strong>
                      </span>
                      {rejectedCount > 0 && (
                        <span className="telemetry-legend-item">
                          <span className="telemetry-dot rose" /> Rejected <strong>{rejectedCount}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="telemetry-track">
                    {approvedCount > 0 && <div className="telemetry-seg emerald" style={{ width: `${(approvedCount / boms.length) * 100}%` }} />}
                    {pendingCount > 0 && <div className="telemetry-seg amber" style={{ width: `${(pendingCount / boms.length) * 100}%` }} />}
                    {changesCount > 0 && <div className="telemetry-seg violet" style={{ width: `${(changesCount / boms.length) * 100}%` }} />}
                    {rejectedCount > 0 && <div className="telemetry-seg rose" style={{ width: `${(rejectedCount / boms.length) * 100}%` }} />}
                  </div>
                </div>
              )
            })()}
          </>
        )}

        {message && (
          <div className="user-message" role="status">
            {message}
          </div>
        )}

        {!showForm && (
          <section className="user-create-banner">
            <div className="user-create-banner-icon">
              <CloudLogoIcon size={24} />
            </div>

            <div className="user-create-banner-text">
              <h2>Create New Infrastructure BOM</h2>
              <p>
                Configure AWS VPCs, subnets, route tables, and EC2 resources and
                submit a Bill of Materials for review.
              </p>
            </div>

            <button
              className="user-primary-btn"
              onClick={() => setShowForm(true)}
            >
              <PlusIcon size={15} />
              <span>Create New BOM</span>
            </button>
          </section>
        )}

        {showForm && (
          <section className="user-panel user-bom-panel">
            <div className="user-panel-heading">
              <div>
                <span className="user-section-label">
                  INFRASTRUCTURE PROVISIONING WIZARD
                </span>

                <h2>
                  {editingBomId
                    ? 'Edit and Resubmit BOM'
                    : 'Create Bill of Materials'}
                </h2>
              </div>

              <button
                type="button"
                className="user-close-btn"
                aria-label="Close BOM form"
                onClick={() => {
                  resetForm()
                  setShowForm(false)
                }}
              >
                <XIcon size={15} />
              </button>
            </div>

            <div className="user-stepper">
              <div className={`user-step-pill ${formPage === 1 ? 'is-active' : 'is-complete'}`}>
                <span className="user-step-num">1</span>
                <span>Resource Configuration</span>
              </div>
              <span className={`user-step-connector ${formPage === 2 ? 'is-filled' : ''}`} aria-hidden="true" />
              <div className={`user-step-pill ${formPage === 2 ? 'is-active' : ''}`}>
                <span className="user-step-num">2</span>
                <span>Review &amp; Submission</span>
              </div>

              <div className="user-blueprint-strip">
                <span className="blueprint-chip indigo">
                  {resources.filter((r) => r.service === 'VPC').length} VPC
                </span>
                <span className="blueprint-chip emerald">
                  {resources.filter((r) => r.service === 'EC2').length} EC2
                </span>
                <span className="blueprint-chip violet">
                  {resources.filter((r) => r.service === 'ROUTE_TABLE').length} Route Table
                </span>
              </div>
            </div>

            <form

              className="user-bom-form"

              onSubmit={handleSubmit}

              noValidate

            >

              {formPage === 1 && (
                <>
              <div className="user-form-section-title">

                Project Information

              </div>

              <div className="user-form-grid">

                <Field label="Cloud Provider *">

                  <select

                    value={cloudProvider}

                    disabled={Boolean(editingBomId)}

                    onChange={async (e) => {

                      const provider = e.target.value

                      setCloudProvider(provider)

                      setResources([newBlankResource()])

                      setActiveIndex(0)

                      await loadMasterData(provider)

                    }}

                  >

                    <option value="">Select Cloud Provider</option>

                    {Object.entries(PROVIDERS).map(

                      ([value, name]) => (

                        <option key={value} value={value}>

                          {name}

                        </option>

                      )

                    )}

                  </select>

                </Field>

                <Field label="Project Name *">

                  <input

                    value={projectName}

                    onChange={(e) =>

                      setProjectName(e.target.value)

                    }

                    placeholder="E-Commerce Application"

                  />

                </Field>

                <Field label="Environment *">

                  <select

                    value={environment}

                    onChange={(e) =>

                      setEnvironment(e.target.value)

                    }

                  >

                    <option value="">Select Environment</option>

                    {[

                      'Development',

                      'Testing',

                      'Staging',

                      'Production'

                    ].map((value) => (

                      <option key={value} value={value}>

                        {value}

                      </option>

                    ))}

                  </select>

                </Field>



              </div>

              <div className="user-form-section-title">

                Resource Configuration

              </div>

              <div className="resource-configuration-list">
                {resources.map((item, index) => {
                  const isExpanded = activeIndex === index
                  const isAdded = addedResourceKeys.includes(item.resourceKey)
                  const vpcConfig = item.vpcConfiguration || {}
                                    const resourceTitle = item.service === 'VPC'
                    ? 'Amazon VPC'
                    : item.service === 'EC2'
                      ? 'Amazon EC2'
                      : item.service === 'ROUTE_TABLE'
                        ? 'Route Table Configuration'
                        : 'New resource'
                  const resourceName = item.service === 'VPC'
                    ? (vpcConfig.mode === 'existing'
                      ? (vpcConfig.existingVpcId || 'Existing VPC')
                      : (vpcConfig.name || 'Unnamed VPC'))
                    : item.service === 'EC2'
                      ? (item.resourceName || 'EC2 resource')
                      : item.service === 'ROUTE_TABLE'
                        ? (vpcOptions.find((vpc) => vpc.resourceKey === item.routeTableVpcResourceKey)?.vpcConfiguration?.name ||
                          vpcOptions.find((vpc) => vpc.resourceKey === item.routeTableVpcResourceKey)?.vpcConfiguration?.existingVpcId ||
                          'Select a VPC')
                        : 'Choose a cloud service'
                  const resourceDetails = item.service === 'VPC'
                    ? [
                        vpcConfig.mode === 'existing'
                          ? 'Existing VPC'
                          : (vpcConfig.ipv4Cidr || 'CIDR not configured'),
                        `${vpcConfig.mode === 'existing'
                          ? (vpcConfig.existingSubnets || []).length
                          : (vpcConfig.subnets || []).length} subnet(s)`
                      ]
                    : item.service === 'EC2'
                      ? [
                          item.instanceType || 'Instance type not selected',
                          `${item.quantity || 1} instance(s) · ${item.storage || 20} GiB`
                        ]
                      : item.service === 'ROUTE_TABLE'
                        ? [
                            `${(vpcOptions.find((vpc) => vpc.resourceKey === item.routeTableVpcResourceKey)?.vpcConfiguration?.routeTables || []).length} route table(s)`
                          ]
                        : ['Configuration not started']

                  const serviceIconClass = item.service === 'VPC'
                    ? 'svc-vpc'
                    : item.service === 'EC2'
                      ? 'svc-ec2'
                      : item.service === 'ROUTE_TABLE'
                        ? 'svc-route'
                        : 'svc-default'

                  return (
                    <div
                      key={item.resourceKey}
                      className={`resource-configuration-card${isExpanded ? ' is-expanded' : ''}`}
                    >
                      <div className="resource-card-header">
                        <div className="resource-card-left">
                          <div className={`resource-card-icon ${serviceIconClass}`}>
                            {item.service === 'VPC'
                              ? <NetworkIcon size={19} />
                              : item.service === 'EC2'
                                ? <ServerIcon size={19} />
                                : item.service === 'ROUTE_TABLE'
                                  ? <RouteIcon size={19} />
                                  : <LayersIcon size={18} />}
                          </div>
                          <div className="resource-card-meta">
                            <div className="resource-card-title-row">
                              <strong>Resource {index + 1}</strong>
                              <span className="resource-card-service">{resourceTitle}</span>
                              <span className={`resource-card-badge ${isAdded ? 'is-added' : 'is-draft'}`}>
                                {isAdded ? 'Added' : 'Draft'}
                              </span>
                            </div>
                            <div className="resource-card-name">{resourceName}</div>
                            {!isExpanded && (
                              <div className="resource-card-details">
                                {resourceDetails.map((detail, detailIndex) => <span key={detailIndex}>{detail}</span>)}
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="user-secondary-btn"
                          style={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
                          onClick={() => setActiveIndex(isExpanded ? -1 : index)}
                        >
                          {isExpanded ? 'Collapse' : isAdded ? 'Edit' : 'Configure'}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="resource-card-body">
                          <h3 className="resource-card-body-title">Configure Resource {index + 1}</h3>
                          <div className="user-form-grid">
                            <Field label="Cloud Service *">
                              <select
                                value={item.service}
                                onChange={(e) => selectService(e.target.value)}
                              >
                                <option value="">Select Cloud Service</option>
                                <option value="VPC" disabled={cloudProvider !== 'aws'}>Amazon VPC</option>
                                <option value="EC2" disabled={cloudProvider !== 'aws'}>Amazon EC2</option>
                                <option value="ROUTE_TABLE" disabled={cloudProvider !== 'aws'}>Route Table Configuration</option>
                                <option disabled>Amazon EBS (Coming Soon)</option>
                                <option disabled>Amazon S3 (Coming Soon)</option>
                                <option disabled>Amazon RDS (Coming Soon)</option>
                              </select>
                            </Field>
                          </div>
                          {isVpc && renderVpcForm()}
                          {isEc2 && renderEc2Form()}
                          {isRouteTable && renderRouteTableForm()}
                          {!item.service && <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>Select a service to configure this resource.</p>}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div

                style={{

                  display: 'flex',

                  gap: 12,

                  marginBottom: 24

                }}

              >

                <button

                  type="button"

                  className="user-primary-btn"

                  onClick={() => {

                    setResources((previous) => [

                      ...previous,

                      newBlankResource()

                    ])

                    setActiveIndex(resources.length)

                  }}

                >

                  + Add New Resource

                </button>

                {resources.length > 1 && (

                  <button

                    type="button"

                    className="user-secondary-btn"

                    onClick={() => {

                      setResources((previous) =>

                        previous.filter(

                          (_, index) => index !== activeIndex

                        )

                      )

                      setActiveIndex(0)

                    }}

                  >

                    Remove Resource

                  </button>

                )}

              </div>
                  <div className="user-form-actions" style={{ justifyContent: 'space-between', marginTop: 8 }}>
                    <button
                      type="button"
                      className="user-secondary-btn"
                      onClick={() => {
                        setShowForm(false)
                        setFormPage(1)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      ← Back to Dashboard
                    </button>
                    <button
                      type="button"
                      className="user-primary-btn"
                      onClick={() => {
                        setFormPage(2)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      Next →
                    </button>
                  </div>
                </>
              )}

              {formPage === 2 && (
                <>
              <div className="user-form-section-title">

                Business Justification

              </div>

              <Field label="Justification *">

                <textarea

                  rows="4"

                  value={justification}

                  onChange={(e) =>

                    setJustification(e.target.value)

                  }

                  placeholder="Explain why the infrastructure is required..."

                />

              </Field>

              {isEc2 && (
                <div className="user-pricing-card">
                  <div className="user-form-section-title">
                    Cloud Cost Estimation
                  </div>

                  {pricing.status === 'Loading' && (
                    <p>Fetching EC2 pricing...</p>
                  )}

                  {pricing.status === 'Idle' && (
                    <p>Select an EC2 instance type to estimate cost.</p>
                  )}

                  {pricing.status === 'Unavailable' && (
                    <p>{pricing.message || 'Pricing unavailable.'}</p>
                  )}

                  {pricing.status === 'Available' &&
                    pricing.data && (
                    <>
                      <h3 className="user-pricing-amount">
                        {Number.isFinite(
                          pricing.data.totalEstimatedMonthlyCost
                        )
                          ? new Intl.NumberFormat('en-US', {
                              style: 'currency',
                              currency:
                                pricing.data.currency || 'USD'
                            }).format(
                              pricing.data.totalEstimatedMonthlyCost
                            )
                          : 'Total estimate unavailable'}
                        {' '}/ month
                      </h3>

                      <p>
                        Instance Type: <strong>{pricing.data.instanceType}</strong>
                      </p>

                      <p>
                        Pricing Source: {pricing.data.pricingSource}
                      </p>

                      <small>
                        This estimate covers only the selected EC2
                        resource. It does not include the full BOM,
                        NAT gateway charges, or all networking costs.
                      </small>
                    </>
                  )}
                </div>
              )}

              {message && (
                <div className="user-message" role="alert" style={{ margin: '16px 0' }}>
                  {message}
                </div>
              )}
              <div className="user-form-actions">

                <button
                  type="button"
                  className="user-secondary-btn"
                  onClick={() => {
                    setFormPage(1)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  disabled={submitting}
                >
                  ← Back
                </button>

                <button

                  type="submit"

                  className="user-primary-btn"

                  disabled={

                    submitting ||

                    masterDataLoading ||

                    cloudProvider !== 'aws'

                  }

                >

                  {submitting

                    ? 'Submitting...'

                    : editingBomId

                      ? 'Resubmit BOM →'

                      : 'Submit BOM →'}

                </button>

                <button

                  type="button"

                  className="user-secondary-btn"

                  onClick={() => {

                    resetForm()

                    setShowForm(false)

                  }}

                >

                  Cancel

                </button>

              </div>
                </>
              )}

            </form>

          </section>

        )}

        {(!showForm || formPage === 2) && (
        <section className="user-panel" id="my-bom-requests">

          <div className="user-panel-heading user-history-heading">

            <div>

              <span className="user-section-label">

                REQUEST MANAGEMENT

              </span>

              <h2>My BOM Requests</h2>

              <p>Track your submitted infrastructure requests and export sheets.</p>

            </div>

            <input

              type="search"

              className="user-search"

              placeholder="Search requests..."

              value={search}

              onChange={(e) => setSearch(e.target.value)}

            />

          </div>

          {filteredBoms.length ? (

            <div className="user-table-wrapper">

              <table className="user-bom-table">

                <thead>

                  <tr>

                    <th>Ticket ID</th>

                    <th>Project</th>

                    <th>Environment</th>

                    <th>Provider</th>

                    <th>Region</th>

                    <th>Resources</th>

                    <th>Status</th>

                    <th>Engineer Remarks</th>

                    <th>Action</th>

                    <th>Submitted</th>

                  </tr>

                </thead>

                <tbody>

                  {filteredBoms.map((bom) => (
                    <tr key={bom._id}>
                      <td className="user-ticket">
                        <code>{bom.ticketId}</code>
                      </td>

                      <td className="user-project-name">{bom.projectName}</td>

                      <td>
                        <span className="user-env-pill">{bom.environment}</span>
                      </td>

                      <td>
                        <span className="user-provider-pill">
                          {(bom.cloudProvider || 'aws').toUpperCase()}
                        </span>
                      </td>

                      <td className="user-mono">{bom.region}</td>

                      <td>{bom.resources?.length || 0}</td>

                      <td>
                        <span
                          className={`user-status ${statusClass(
                            bom.status
                          )}`}
                        >
                          {bom.status}
                        </span>
                      </td>

                      <td className="user-remarks">{bom.engineerRemarks || '—'}</td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <BomCsvDownload
                            bomId={bom._id}
                            ticketId={bom.ticketId}
                            className="user-secondary-btn"
                          />

                          {bom.status === 'Changes Requested' ? (
                            <button
                              type="button"
                              className="user-edit-btn"
                              onClick={() => editBom(bom)}
                            >
                              Edit / Resubmit
                            </button>
                          ) : null}
                        </div>
                      </td>

                      <td>
                        {bom.createdAt
                          ? new Date(
                              bom.createdAt
                            ).toLocaleDateString()
                          : '—'}
                      </td>
                    </tr>
                  ))}

                </tbody>

              </table>

            </div>

          ) : (

            <div className="user-empty-state">
              <div className="user-empty-icon">
                <LayersIcon size={26} />
              </div>

              <h3>
                {search
                  ? 'No matching requests'
                  : 'No BOM requests yet'}
              </h3>

              <p>
                {search
                  ? 'Try adjusting your search query.'
                  : 'Create your first AWS infrastructure request to get started.'}
              </p>

              <button
                className="user-primary-btn"
                onClick={() => setShowForm(true)}
              >
                <PlusIcon size={15} />
                <span>Create New BOM</span>
              </button>
            </div>

          )}

        </section>
        )}
      </div>
    </AppShell>
  )
}

export default UserDashboard
